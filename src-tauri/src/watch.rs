//! Watches the folder of the project that is open, and tells the window when something in it changes
//! and when all is still again. What the change means is the engine's to say.

use std::collections::HashSet;
use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Component, Path, PathBuf, Prefix};
use std::sync::mpsc::{RecvTimeoutError, channel};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use engine_host::Fault;
use notify::event::ModifyKind;
use notify::{Config, Event, EventKind, PollWatcher, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::State;
use tauri::ipc::Channel;

/// How long nothing has to change before all is still. A program that saves a file can write
/// it in several goes.
const STILL: Duration = Duration::from_secs(2);

/// How often the files of a folder on another computer are compared with what they were. Windows is
/// told of a change there only by that computer, and not every one tells.
const COMPARED: Duration = Duration::from_secs(15);

/// The folders at the top of a project that are not watched: the paper is built in the first, and git
/// writes in the second.
const LEFT_OUT: [&str; 2] = ["build", ".git"];
/// The folder the engine writes in at each check, which would start another. It is in the one the
/// paper is built in, which a project can call what it likes.
const EACH_CHECK: &str = ".cache";

type Watching = Box<dyn Watcher + Send>;

/// What the window is told of the folder.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Said {
    /// Something in it has changed, and more may.
    Changing,
    /// Nothing has changed since, for a while.
    Still,
    /// The folder went, another is in its place, or Windows tells no more of it. It has to be
    /// watched anew.
    Lost,
}

/// The folder that is watched, where one is.
#[derive(Default)]
pub struct Watched(Mutex<Held>);

#[derive(Default)]
struct Held {
    /// Counts what was asked for. A large folder on another computer takes long to begin with, and
    /// is not kept where something else was asked for meanwhile.
    asked: u64,
    watching: Option<Watching>,
}

impl Watched {
    fn held(&self) -> MutexGuard<'_, Held> {
        // The lock guards a handle, which is whole even where a thread that held it panicked.
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Leaves the folder that is watched. What it returns is for the one that is watched next.
    fn leave(&self) -> u64 {
        let mut held = self.held();
        held.watching = None;
        held.asked += 1;
        held.asked
    }

    fn keep(&self, asked: u64, watching: Watching) {
        let mut held = self.held();
        if held.asked == asked {
            held.watching = Some(watching);
        }
    }
}

/// Watches this folder, and no longer the one before. Of one that is not watched whole, only what
/// comes into it and goes from it is told.
#[tauri::command(async)]
pub fn project_watch(
    watched: State<'_, Watched>,
    folder: PathBuf,
    whole: bool,
    said: Channel<Said>,
) -> Result<(), Fault> {
    let asked = watched.leave();
    let how = How { whole, still: STILL, compared: is_elsewhere(&folder).then_some(COMPARED) };
    let watching = watch(&folder, how, move |what| {
        // It fails once the window is gone, and then there is nobody to tell.
        let _ = said.send(what);
    })?;
    watched.keep(asked, watching);
    Ok(())
}

#[tauri::command(async)]
pub fn project_leave(watched: State<'_, Watched>) {
    watched.leave();
}

/// Whether a folder is on another computer. A drive's letter can stand for one, and the whole path
/// Windows gives says so.
fn is_elsewhere(folder: &Path) -> bool {
    fs::canonicalize(folder).is_ok_and(|whole| is_shared(&whole))
}

fn is_shared(whole: &Path) -> bool {
    let Some(Component::Prefix(first)) = whole.components().next() else { return false };
    matches!(first.kind(), Prefix::VerbatimUNC(..) | Prefix::UNC(..))
}

/// How a folder is watched.
#[derive(Clone, Copy)]
struct How {
    /// With all that is in it, or only what comes into it and goes from it.
    whole: bool,
    still: Duration,
    /// How often its files are compared, where Windows may not tell of a change.
    compared: Option<Duration>,
}

/// Watches until what it returns is dropped.
fn watch(folder: &Path, how: How, say: impl Fn(Said) + Send + 'static) -> Result<Watching, Fault> {
    let not_watched = |why: String| Fault::new("not-watched", Some(why));
    if !folder.is_absolute() {
        return Err(not_watched(folder.display().to_string()));
    }
    let (tell, told) = channel();
    let mut ear = Ear { root: folder.to_path_buf(), how, errors: HashSet::new() };
    let hear = move |event: notify::Result<Event>| {
        if let Some(said) = ear.hear(event) {
            let _ = tell.send(said);
        }
    };
    let begin = || -> notify::Result<Watching> {
        let config = Config::default();
        let mut watching: Watching = match how.compared {
            Some(often) => Box::new(PollWatcher::new(hear, config.with_poll_interval(often))?),
            None => Box::new(RecommendedWatcher::new(hear, config)?),
        };
        let depth = if how.whole { RecursiveMode::Recursive } else { RecursiveMode::NonRecursive };
        watching.watch(folder, depth)?;
        Ok(watching)
    };
    let watching = begin().map_err(|error| not_watched(error.to_string()))?;
    // The window reads the project after this, so what was heard until now is nothing new to it.
    if told.try_iter().any(|said| said == Said::Lost) {
        return Err(not_watched(folder.display().to_string()));
    }
    let root = folder.to_path_buf();
    let first = which(&root);
    let mut looked = Instant::now();
    // Whether another folder has its place now. Windows goes on telling of a folder under the name it
    // has now, so this is looked at again and again, and not at each change of many.
    let mut replaced = move || {
        if how.compared.is_some() || looked.elapsed() < how.still {
            return false;
        }
        looked = Instant::now();
        which(&root) != first
    };
    thread::spawn(move || {
        loop {
            let mut lost = match told.recv_timeout(how.still) {
                Ok(said) => said == Said::Lost,
                Err(RecvTimeoutError::Disconnected) => return,
                Err(RecvTimeoutError::Timeout) if replaced() => true,
                Err(RecvTimeoutError::Timeout) => continue,
            };
            say(Said::Changing);
            loop {
                // The one that was here can go on changing without end.
                if replaced() {
                    return say(Said::Lost);
                }
                match told.recv_timeout(how.still) {
                    Ok(said) => lost |= said == Said::Lost,
                    Err(RecvTimeoutError::Timeout) => break,
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            }
            if lost {
                return say(Said::Lost);
            }
            say(Said::Still);
        }
    });
    Ok(watching)
}

/// What tells a folder from another of its name: the number the disk knows it by, and when it was
/// made, since a memory stick can give a new folder the number of one that went. `None` where there is
/// none.
fn which(folder: &Path) -> Option<u64> {
    // It is open for this moment alone: Windows renames no folder while one in it is open.
    let open = same_file::Handle::from_path(folder).ok()?;
    let made = open.as_file().metadata().ok()?.created().ok();
    let mut hasher = DefaultHasher::new();
    (&open, made).hash(&mut hasher);
    Some(hasher.finish())
}

/// Hears what the library says of a folder, and tells what of it counts.
struct Ear {
    root: PathBuf,
    how: How,
    /// What could not be read so far.
    errors: HashSet<String>,
}

impl Ear {
    fn hear(&mut self, event: notify::Result<Event>) -> Option<Said> {
        match event {
            // One on another computer can be away for a while, and is compared again once it is back.
            Ok(event) if self.how.compared.is_none() && self.went(&event) => Some(Said::Lost),
            Ok(event) => self.matters(&event).then_some(Said::Changing),
            // What cannot be read is said again each time the files are compared, and may have been a
            // change the first time.
            Err(error) if self.how.compared.is_some() => {
                let left_out = !error.paths.is_empty() && self.left_out(&error.paths, false);
                (!left_out && self.errors.insert(error.to_string())).then_some(Said::Changing)
            }
            // Windows tells no more after an error.
            Err(_) => Some(Said::Lost),
        }
    }

    /// Whether the folder itself is gone.
    fn went(&self, event: &Event) -> bool {
        matches!(event.kind, EventKind::Remove(_)) && event.paths.contains(&self.root)
    }

    /// Whether any of what changed is outside the folders left out. The date of a folder is not: it
    /// changes with what is in the folder, which is told by itself, and can be seen to change later.
    fn matters(&self, event: &Event) -> bool {
        let (came_or_went, dated) = match event.kind {
            EventKind::Create(_) | EventKind::Remove(_) => (true, false),
            EventKind::Modify(ModifyKind::Name(_)) => (true, false),
            EventKind::Modify(_) => (false, true),
            _ => (false, false),
        };
        let counts = self.how.whole || came_or_went;
        event.need_rescan() || (counts && !self.left_out(&event.paths, dated))
    }

    fn left_out(&self, paths: &[PathBuf], dated: bool) -> bool {
        paths.iter().all(|path| {
            let mut names = path.strip_prefix(&self.root).into_iter().flatten();
            let named = names
                .clone()
                .next()
                .is_some_and(|first| LEFT_OUT.iter().any(|name| first.eq_ignore_ascii_case(name)));
            named
                || names.any(|name| name.eq_ignore_ascii_case(EACH_CHECK))
                || (dated && path.is_dir())
        })
    }
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::fs::OpenOptions;
    use std::os::windows::fs::{FileTimesExt, OpenOptionsExt};
    use std::process::Command;
    use std::sync::mpsc::Receiver;

    use notify::event::{CreateKind, DataChange, Flag, RemoveKind};
    use serde_json::Value;

    use super::*;

    /// What Windows wants said to open a folder as a file is opened, `FILE_FLAG_BACKUP_SEMANTICS`.
    const OF_A_FOLDER: u32 = 0x0200_0000;
    const SHORT: Duration = Duration::from_millis(300);
    /// Long enough for a computer that is busy.
    const LONG: Duration = Duration::from_secs(20);
    /// As a project on this computer is watched.
    const HERE: How = How { whole: true, still: SHORT, compared: None };
    const ELSEWHERE: How = How { compared: Some(SHORT), ..HERE };

    /// A project's folder of the test's own, removed with it.
    struct Project(PathBuf);

    impl Project {
        fn new(name: &str) -> Self {
            let folder =
                std::env::temp_dir().join(format!("mg-watch-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&folder);
            let project = Self(folder);
            project.make();
            project
        }

        fn make(&self) {
            for one in ["manuscript", "build", ".git", "analysis/build"] {
                fs::create_dir_all(self.0.join(one)).unwrap();
            }
        }

        fn watched(&self, how: How) -> Told {
            let (tell, told) = channel();
            let say = move |said| tell.send(said).unwrap_or_default();
            Told { watching: watch(&self.0, how, say).unwrap(), told }
        }

        fn write(&self, file: &str) {
            fs::write(self.0.join(file), "論文").unwrap();
        }
    }

    impl Drop for Project {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    /// Windows renames no folder while one in it is open, as it is for a moment while its files are
    /// compared.
    fn renamed(from: &Path, to: &Path) {
        let since = Instant::now();
        while let Err(error) = fs::rename(from, to) {
            assert!(since.elapsed() < LONG, "{error}");
            thread::sleep(Duration::from_millis(5));
        }
    }

    /// What is told of a folder while it is watched.
    struct Told {
        watching: Watching,
        told: Receiver<Said>,
    }

    impl Told {
        fn next(&self) -> Said {
            self.told.recv_timeout(LONG).unwrap()
        }

        /// One change, told as it begins and once it is over.
        fn once(&self) {
            assert_eq!([self.next(), self.next()], [Said::Changing, Said::Still]);
        }

        fn nothing(&self) {
            assert_eq!(self.told.recv_timeout(SHORT * 6), Err(RecvTimeoutError::Timeout));
        }

        /// One change that can be told in parts, and then nothing more. A comparison can fall in the
        /// middle of it, and a busy computer can stop for longer than a file has to be still.
        fn few(&self) {
            self.at_most(10);
        }

        fn at_most(&self, most: u128) {
            self.once();
            let mut more = 0;
            while let Ok(said) = self.told.recv_timeout(SHORT * 6) {
                assert_ne!(said, Said::Lost);
                more += 1;
                assert!(more < most, "told {more} times more");
            }
        }
    }

    #[test]
    fn a_file_written_several_times_is_told_once_and_again_when_it_is_still() {
        let project = Project::new("once");
        // A busy computer can take far longer between two of the writes than it is asked to.
        let told = project.watched(How { still: SHORT * 4, ..HERE });
        project.write("manuscript/main.md");
        assert_eq!(told.next(), Said::Changing);
        for _ in 0..5 {
            project.write("manuscript/main.md");
            thread::sleep(SHORT / 6);
            assert!(told.told.try_recv().is_err(), "told while the file was being written");
        }
        assert_eq!(told.next(), Said::Still);
        told.nothing();
        project.write("paper.yaml");
        told.once();
    }

    #[test]
    fn what_a_check_writes_is_not_told_and_a_folder_of_the_same_name_deeper_is() {
        for how in [HERE, ELSEWHERE] {
            let project = Project::new("left-out");
            fs::remove_dir(project.0.join("build")).unwrap();
            let told = project.watched(how);
            // The first check makes the folder, which changes the date of the project's own. Dates
            // are compared to the second.
            thread::sleep(Duration::from_millis(1100));
            fs::create_dir(project.0.join("build")).unwrap();
            project.write("build/last-check.json");
            project.write(".git/index");
            told.nothing();
            project.write("analysis/build/results.json");
            told.once();
        }
    }

    /// A project can call the folder its paper is built in what it likes.
    #[test]
    fn what_a_check_writes_is_not_told_whatever_the_folder_is_called() {
        for how in [HERE, ELSEWHERE] {
            let project = Project::new("called");
            fs::create_dir_all(project.0.join("out/.cache")).unwrap();
            project.write("out/paper.docx");
            let told = project.watched(how);
            thread::sleep(Duration::from_millis(1100));
            project.write("out/.cache/last-check.json");
            told.nothing();
            project.write("out/paper.docx");
            told.once();
        }
    }

    #[test]
    fn many_changes_at_once_are_told_as_few() {
        let project = Project::new("many");
        let told = project.watched(HERE);
        let began = Instant::now();
        for number in 0..1500 {
            project.write(&format!("analysis/{number}.csv"));
        }
        // A busy computer can stop between two of them for as long as a file has to be still, and
        // each such stop is told, with what comes after it. There was time for so many of them.
        let stops = began.elapsed().as_millis() / SHORT.as_millis();
        told.at_most(10 + 2 * stops);
    }

    #[test]
    fn of_a_folder_that_is_not_watched_whole_only_what_comes_and_goes_is_told() {
        for compared in [None, Some(SHORT)] {
            let project = Project::new("top");
            project.write("notes.txt");
            let told = project.watched(How { whole: false, compared, ..HERE });
            thread::sleep(Duration::from_millis(20));
            fs::write(project.0.join("notes.txt"), "longer than it was").unwrap();
            project.write("manuscript/main.md");
            told.nothing();
            project.write("paper.yaml");
            told.once();
        }
    }

    #[test]
    fn a_folder_that_goes_is_lost_and_can_be_watched_again_once_it_is_back() {
        let project = Project::new("gone");
        let told = project.watched(HERE);
        fs::remove_dir_all(&project.0).unwrap();
        assert_eq!([told.next(), told.next()], [Said::Changing, Said::Lost]);
        assert!(watch(&project.0, HERE, |_| {}).is_err());
        project.make();
        let told = project.watched(HERE);
        project.write("paper.yaml");
        told.once();
    }

    #[test]
    fn a_folder_that_another_takes_the_place_of_is_lost() {
        let project = Project::new("replaced");
        let told = project.watched(HERE);
        let old = Project(project.0.with_extension("old"));
        renamed(&project.0, &old.0);
        project.make();
        assert_eq!([told.next(), told.next()], [Said::Changing, Said::Lost]);
        // It is told once.
        assert_eq!(told.told.recv_timeout(LONG), Err(RecvTimeoutError::Disconnected));
    }

    /// A memory stick can give a new folder the number of the one that was there before it.
    #[test]
    fn a_folder_of_the_same_number_made_at_another_moment_is_another_one() {
        let project = Project::new("number");
        let first = which(&project.0);
        assert!(first.is_some());
        assert_eq!(which(&project.0), first);
        let open = OpenOptions::new().write(true).custom_flags(OF_A_FOLDER).open(&project.0);
        let earlier = std::time::UNIX_EPOCH + Duration::from_secs(1_000_000_000);
        open.unwrap().set_times(fs::FileTimes::new().set_created(earlier)).unwrap();
        assert_ne!(which(&project.0), first);
    }

    /// As a copy that keeps the dates is.
    #[test]
    fn a_folder_made_at_the_same_moment_is_another_one_all_the_same() {
        let project = Project::new("dated");
        let told = project.watched(HERE);
        let copy = Project(project.0.with_extension("copy"));
        copy.make();
        let made = fs::metadata(&project.0).unwrap().created().unwrap();
        let dates = fs::FileTimes::new().set_created(made);
        let folder =
            OpenOptions::new().write(true).custom_flags(OF_A_FOLDER).open(&copy.0).unwrap();
        folder.set_times(dates).unwrap();
        drop(folder);
        assert_eq!(fs::metadata(&copy.0).unwrap().created().unwrap(), made);
        let old = Project(project.0.with_extension("old"));
        renamed(&project.0, &old.0);
        renamed(&copy.0, &project.0);
        assert_eq!([told.next(), told.next()], [Said::Changing, Said::Lost]);
    }

    #[test]
    fn another_folder_is_noticed_while_the_one_that_was_there_goes_on_changing() {
        let project = Project::new("busy");
        let told = project.watched(HERE);
        let old = Project(project.0.with_extension("old"));
        renamed(&project.0, &old.0);
        project.make();
        let since = Instant::now();
        while told.told.try_recv() != Ok(Said::Lost) {
            assert!(since.elapsed() < LONG, "it was not noticed");
            old.write("analysis/log.txt");
            thread::sleep(SHORT / 6);
        }
    }

    #[test]
    fn a_folder_on_another_computer_that_is_away_for_a_while_is_still_watched() {
        let project = Project::new("away");
        let told = project.watched(ELSEWHERE);
        let away = Project(project.0.with_extension("away"));
        renamed(&project.0, &away.0);
        told.few();
        renamed(&away.0, &project.0);
        told.few();
        project.write("paper.yaml");
        told.few();
    }

    #[test]
    fn where_windows_may_not_tell_the_files_are_compared() {
        let project = Project::new("compared");
        let told = project.watched(ELSEWHERE);
        project.write("build/last-check.json");
        told.nothing();
        project.write("manuscript/main.md");
        told.few();
    }

    #[test]
    #[cfg(windows)]
    fn a_folder_that_may_not_be_read_is_no_change_each_time_the_files_are_compared() {
        let project = Project::new("closed");
        let closed = project.0.join("analysis");
        let everyone = |what: &[&str]| {
            assert!(
                Command::new("icacls").arg(&closed).args(what).output().unwrap().status.success()
            );
        };
        everyone(&["/deny", "*S-1-1-0:(RD)"]);
        let refused = fs::read_dir(&closed).is_err();
        let told = project.watched(ELSEWHERE);
        let nothing = told.told.recv_timeout(SHORT * 6);
        project.write("manuscript/main.md");
        let change = told.told.recv_timeout(LONG);
        everyone(&["/remove:d", "*S-1-1-0"]);
        assert!(refused, "the folder could be read all the same");
        assert_eq!(nothing, Err(RecvTimeoutError::Timeout));
        assert_eq!(change, Ok(Said::Changing));
    }

    #[test]
    fn what_the_library_says_is_heard_for_what_it_is() {
        let root = PathBuf::from("C:\\papers");
        let ear = |how| Ear { root: root.clone(), how, errors: HashSet::new() };
        let at = |kind, path: &str| Ok(Event::new(kind).add_path(root.join(path)));
        let written = EventKind::Modify(ModifyKind::Data(DataChange::Any));
        let made = EventKind::Create(CreateKind::Any);
        let gone = EventKind::Remove(RemoveKind::Folder);
        let mut here = ear(HERE);
        // Windows could not count the changes.
        let lost_count = || Ok(Event::new(EventKind::Other).set_flag(Flag::Rescan));
        assert_eq!(here.hear(lost_count()), Some(Said::Changing));
        assert_eq!(here.hear(at(written, "paper.yaml")), Some(Said::Changing));
        assert_eq!(here.hear(at(written, "Build\\.cache\\last-check.json")), None);
        let both = at(written, "build").map(|event| event.add_path(root.join("paper.yaml")));
        assert_eq!(here.hear(both), Some(Said::Changing));
        assert_eq!(here.hear(at(gone, "manuscript")), Some(Said::Changing));
        assert_eq!(here.hear(at(gone, "")), Some(Said::Lost));
        let no = |path: &str| Err(notify::Error::generic("no").add_path(root.join(path)));
        assert_eq!(here.hear(no("manuscript")), Some(Said::Lost));
        // The files that are compared go on being, and what could not be read is said each time.
        let mut elsewhere = ear(ELSEWHERE);
        assert_eq!(elsewhere.hear(no("manuscript")), Some(Said::Changing));
        assert_eq!(elsewhere.hear(no("manuscript")), None);
        assert_eq!(elsewhere.hear(no("analysis")), Some(Said::Changing));
        assert_eq!(elsewhere.hear(no("build")), None);
        assert_eq!(elsewhere.hear(at(gone, "")), Some(Said::Changing));
        assert_eq!(elsewhere.hear(Err(notify::Error::generic("no"))), Some(Said::Changing));
        let mut top = ear(How { whole: false, ..HERE });
        assert_eq!(top.hear(at(written, "notes.txt")), None);
        assert_eq!(top.hear(at(made, "paper.yaml")), Some(Said::Changing));
        assert_eq!(top.hear(lost_count()), Some(Said::Changing));
    }

    #[test]
    fn a_folder_on_another_computer_is_known_by_its_whole_path() {
        for (whole, shared) in [
            (r"\\?\UNC\server\share\papers", true),
            (r"\\server\share\papers", true),
            (r"\\?\C:\papers", false),
            (r"C:\papers", false),
        ] {
            assert_eq!(is_shared(Path::new(whole)), shared, "{whole}");
        }
        assert!(!is_elsewhere(&std::env::temp_dir()));
    }

    #[test]
    fn a_folder_that_is_left_is_no_longer_told_of() {
        let project = Project::new("left");
        let Told { watching, told } = project.watched(HERE);
        project.write("paper.yaml");
        assert_eq!(told.recv_timeout(LONG), Ok(Said::Changing));
        drop(watching);
        project.write("manuscript/main.md");
        assert_eq!(told.recv_timeout(LONG), Err(RecvTimeoutError::Disconnected));
    }

    #[test]
    fn a_folder_that_was_long_to_begin_with_is_not_kept_once_another_was_asked_for() {
        let project = Project::new("late");
        let watched = Watched::default();
        let first = watched.leave();
        let second = watched.leave();
        watched.keep(first, project.watched(HERE).watching);
        assert!(watched.held().watching.is_none());
        watched.keep(second, project.watched(HERE).watching);
        assert!(watched.held().watching.is_some());
        watched.leave();
        assert!(watched.held().watching.is_none());
    }

    #[test]
    fn a_folder_that_cannot_be_watched_is_said() {
        for folder in ["C:\\there is no such folder", "manuscript"] {
            for how in [HERE, ELSEWHERE] {
                let fault = watch(Path::new(folder), how, |_| {}).err().unwrap();
                assert_eq!(serde_json::to_value(fault).unwrap()["code"], "not-watched", "{folder}");
            }
        }
    }

    #[test]
    fn the_words_are_those_the_window_knows() {
        let said = serde_json::to_value([Said::Changing, Said::Still, Said::Lost]).unwrap();
        assert_eq!(said, serde_json::json!(["changing", "still", "lost"]));
        let words: Value = serde_json::from_str(include_str!("../../locales/en/app.json")).unwrap();
        assert!(words["project"]["faults"]["not-watched"].is_string());
    }
}
