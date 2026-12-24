//! Watches the folder of the project that is open, and tells the window when something in it has
//! changed and then stayed still. What the change means is the engine's to say.

use std::fs;
use std::path::{Component, Path, PathBuf, Prefix};
use std::sync::mpsc::{RecvTimeoutError, channel};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use engine_host::Fault;
use notify::event::ModifyKind;
use notify::{Config, Event, EventKind, PollWatcher, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::State;
use tauri::ipc::Channel;

/// How long nothing has to change before the window is told. A program that saves a file can write
/// it in several goes.
const STILL: Duration = Duration::from_secs(2);

/// How often the files of a folder on another computer are compared with what they were. Windows is
/// told of a change there only by that computer, and not every one tells.
const COMPARED: Duration = Duration::from_secs(15);

/// The folders at the top of a project that are not watched: the engine writes in the first at each
/// check, which would start another, and git in the second.
const LEFT_OUT: [&str; 2] = ["build", ".git"];

/// The folder that is watched, where one is.
#[derive(Default)]
pub struct Watched(Mutex<Option<Box<dyn Watcher + Send>>>);

impl Watched {
    fn held(&self) -> MutexGuard<'_, Option<Box<dyn Watcher + Send>>> {
        // The lock guards a handle, which is whole even where a thread that held it panicked.
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Watches this folder, and no longer the one before.
#[tauri::command(async)]
pub fn project_watch(
    watched: State<'_, Watched>,
    folder: PathBuf,
    changed: Channel<()>,
) -> Result<(), Fault> {
    let mut held = watched.held();
    *held = None;
    let compared = is_elsewhere(&folder).then_some(COMPARED);
    *held = Some(watch(&folder, STILL, compared, move || {
        // It fails once the window is gone, and then there is nobody to tell.
        let _ = changed.send(());
    })?);
    Ok(())
}

#[tauri::command(async)]
pub fn project_leave(watched: State<'_, Watched>) {
    *watched.held() = None;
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

/// Watches until what it returns is dropped: as Windows tells of changes, or by comparing the files
/// each time that long has passed.
fn watch(
    folder: &Path,
    still: Duration,
    compared: Option<Duration>,
    changed: impl Fn() + Send + 'static,
) -> Result<Box<dyn Watcher + Send>, Fault> {
    let not_watched = |why: String| Fault::new("not-watched", Some(why));
    if !folder.is_absolute() {
        return Err(not_watched(folder.display().to_string()));
    }
    let (tell, told) = channel();
    let root = folder.to_path_buf();
    let hear = move |event: notify::Result<Event>| {
        // What could not be read may have been a change.
        if event.map_or(true, |event| matters(&root, &event)) {
            let _ = tell.send(());
        }
    };
    let begin = || -> notify::Result<Box<dyn Watcher + Send>> {
        let config = Config::default();
        let mut watcher: Box<dyn Watcher + Send> = match compared {
            Some(often) => Box::new(PollWatcher::new(hear, config.with_poll_interval(often))?),
            None => Box::new(RecommendedWatcher::new(hear, config)?),
        };
        watcher.watch(folder, RecursiveMode::Recursive)?;
        Ok(watcher)
    };
    let watcher = begin().map_err(|error| not_watched(error.to_string()))?;
    thread::spawn(move || {
        while told.recv().is_ok() {
            loop {
                match told.recv_timeout(still) {
                    Ok(()) => {}
                    Err(RecvTimeoutError::Timeout) => break changed(),
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            }
        }
    });
    Ok(watcher)
}

/// Whether any of what changed is outside the folders left out. The date of a folder is not: it
/// changes with what is in the folder, which is told by itself, and can be seen to change later.
fn matters(root: &Path, event: &Event) -> bool {
    let dated = match event.kind {
        EventKind::Modify(ModifyKind::Name(_)) => false,
        EventKind::Modify(_) => true,
        _ => false,
    };
    let left_out = |path: &PathBuf| {
        let first = path.strip_prefix(root).ok().and_then(|inside| inside.components().next());
        let named = first.is_some_and(|first| {
            LEFT_OUT.iter().any(|name| first.as_os_str().eq_ignore_ascii_case(name))
        });
        named || (dated && path.is_dir())
    };
    event.need_rescan() || !event.paths.iter().all(left_out)
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::sync::mpsc::Receiver;

    use notify::event::Flag;
    use serde_json::Value;

    use super::*;

    const SHORT: Duration = Duration::from_millis(300);
    /// Long enough for a computer that is busy.
    const LONG: Duration = Duration::from_secs(20);

    /// A project's folder of the test's own, removed with it.
    struct Project(PathBuf);

    impl Project {
        fn new(name: &str) -> Self {
            let folder =
                std::env::temp_dir().join(format!("mg-watch-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&folder);
            for one in ["manuscript", "build", ".git", "analysis/build"] {
                fs::create_dir_all(folder.join(one)).unwrap();
            }
            Self(folder)
        }

        fn watched(&self) -> (Box<dyn Watcher + Send>, Receiver<()>) {
            self.watched_by(None)
        }

        fn watched_by(
            &self,
            compared: Option<Duration>,
        ) -> (Box<dyn Watcher + Send>, Receiver<()>) {
            let (tell, told) = channel();
            let changed = move || tell.send(()).unwrap_or_default();
            (watch(&self.0, SHORT, compared, changed).unwrap(), told)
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

    #[test]
    fn a_file_written_several_times_is_told_once_and_when_it_is_still() {
        let project = Project::new("once");
        let (_watcher, told) = project.watched();
        for _ in 0..5 {
            project.write("manuscript/main.md");
            thread::sleep(SHORT / 6);
            assert!(told.try_recv().is_err(), "told while the file was being written");
        }
        told.recv_timeout(LONG).unwrap();
        assert!(told.recv_timeout(SHORT * 4).is_err(), "told twice of one change");
        project.write("paper.yaml");
        told.recv_timeout(LONG).unwrap();
    }

    #[test]
    fn what_a_check_writes_is_not_told_and_a_folder_of_the_same_name_deeper_is() {
        for compared in [None, Some(SHORT)] {
            let project = Project::new("left-out");
            fs::remove_dir(project.0.join("build")).unwrap();
            let (_watcher, told) = project.watched_by(compared);
            // The first check makes the folder, which changes the date of the project's own. Dates
            // are compared to the second.
            thread::sleep(Duration::from_millis(1100));
            fs::create_dir(project.0.join("build")).unwrap();
            project.write("build/last-check.json");
            project.write(".git/index");
            assert!(told.recv_timeout(SHORT * 6).is_err(), "{compared:?}");
            project.write("analysis/build/results.json");
            told.recv_timeout(LONG).unwrap();
        }
    }

    #[test]
    fn many_changes_at_once_are_told_as_few() {
        let project = Project::new("many");
        let (_watcher, told) = project.watched();
        for number in 0..1500 {
            project.write(&format!("analysis/{number}.csv"));
        }
        told.recv_timeout(LONG).unwrap();
        // A busy computer can stop for longer than a file has to be still, though not often.
        let mut more = 0;
        while told.recv_timeout(SHORT * 4).is_ok() {
            more += 1;
        }
        assert!(more < 5, "told {more} times more");
    }

    #[test]
    fn changes_windows_could_not_count_are_a_change() {
        let root = Path::new("C:\\papers");
        let lost = Event::new(EventKind::Other).set_flag(Flag::Rescan);
        assert!(matters(root, &lost));
        let at = |path: &str| Event::new(EventKind::Any).add_path(root.join(path));
        assert!(matters(root, &at("paper.yaml")));
        assert!(!matters(root, &at("Build\\.cache\\last-check.json")));
        assert!(matters(root, &at("build").add_path(root.join("paper.yaml"))));
    }

    #[test]
    fn where_windows_may_not_tell_the_files_are_compared() {
        let project = Project::new("compared");
        let (_watcher, told) = project.watched_by(Some(SHORT));
        project.write("build/last-check.json");
        assert!(told.recv_timeout(SHORT * 6).is_err());
        project.write("manuscript/main.md");
        told.recv_timeout(LONG).unwrap();
        assert!(told.recv_timeout(SHORT * 6).is_err(), "told twice of one change");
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
        let (watcher, told) = project.watched();
        project.write("paper.yaml");
        drop(watcher);
        project.write("manuscript/main.md");
        assert_eq!(told.recv_timeout(LONG), Err(RecvTimeoutError::Disconnected));
    }

    #[test]
    fn a_folder_that_cannot_be_watched_is_said() {
        for folder in ["C:\\there is no such folder", "manuscript"] {
            let fault = watch(Path::new(folder), SHORT, None, || {}).err().unwrap();
            assert_eq!(serde_json::to_value(fault).unwrap()["code"], "not-watched", "{folder}");
        }
    }

    #[test]
    fn the_code_has_its_words() {
        let words: Value = serde_json::from_str(include_str!("../../locales/en/app.json")).unwrap();
        assert!(words["project"]["faults"]["not-watched"].is_string());
    }
}
