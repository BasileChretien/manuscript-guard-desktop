//! The files that go with an audit: its report as a PDF, the paper with its findings as Word comments,
//! each citation beside its sentence, and the start of a reviewer's own report, which a comparison of
//! two versions has too. The engine writes them as it reads, to a folder made here for that run alone.
//! The person saves a copy of one, and Windows asks them where: the window says which file, and never
//! names a place. So the start of their report, which they go on with in Word, is opened from here once it
//! is saved. The files hold what the paper says, so the folder goes when another audit begins and
//! when the app ends. One that a crash left goes when the app starts again. An empty one goes at the
//! first audit or start once it is a minute old: another app may be making it.
//!
//! Of a paper somebody else wrote the folder is made in that paper's own, which the engine marked, so
//! that nothing of it is anywhere else. One that a crash left there goes at the next audit of the paper,
//! or as the paper is about to be deleted. The person can find it there, and go on with their report in
//! it. So the app notes what the engine wrote, and removes from there what is still as it noted it. What
//! the person wrote stays, and so does all of a folder that nothing was noted of.

use std::fs::{self, DirEntry, File, OpenOptions};
use std::io::{Error, ErrorKind, Result as Done, Seek};
use std::os::windows::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, SystemTime};

use engine_host::Fault;
use serde::{Deserialize, Serialize};
use tauri::{State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::{documents, theirs};

/// How the name of each folder begins.
const NAME: &str = "manuscript-guard-audit-";
/// A file that the app keeps open in its folder, for itself alone. Windows closes it when the app
/// ends, however it ends, so a folder is nobody's when its file can be opened. One without it is
/// being made, or was when its app crashed. What the engine wrote is noted in it. Where the person's own
/// files are all that is left in a folder, it goes, and the app removes nothing of that folder from then on.
const HELD: &str = "in-use";
/// Far longer than it takes to make one and its file.
const BEING_MADE: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Which {
    Report,
    Commented,
    Cited,
    Draft,
}

impl Which {
    const ALL: [Self; 4] = [Self::Report, Self::Commented, Self::Cited, Self::Draft];

    fn ending(self) -> &'static str {
        match self {
            Self::Report => "pdf",
            Self::Cited => "html",
            // Word opens it with its headings in place, and the engine makes it with no other program.
            Self::Commented | Self::Draft => "docx",
        }
    }

    /// Two of them are Word files, so the draft has a name of its own.
    fn within(self, folder: &Path) -> PathBuf {
        let name = if matches!(self, Self::Draft) { "draft" } else { "audit" };
        folder.join(name).with_extension(self.ending())
    }
}

/// Where the engine is to write each. Neither is there yet: it writes over nothing.
#[derive(Debug, Serialize)]
pub struct Places {
    report: PathBuf,
    commented: PathBuf,
    cited: PathBuf,
    draft: PathBuf,
}

/// A file as the engine left it.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
struct Written {
    name: String,
    size: u64,
    changed: SystemTime,
}

impl Written {
    fn of(file: &Path) -> Option<Self> {
        let about = fs::symlink_metadata(file).ok()?;
        let name = file.file_name()?.to_str()?.to_owned();
        Some(Self { name, size: about.len(), changed: about.modified().ok()? })
    }
}

/// Where the folder of an audit is.
#[derive(Clone, Copy, PartialEq)]
enum Within {
    /// Among the computer's temporary files. All of it is the app's.
    Temporary,
    /// In that of a paper somebody else wrote, where the person can have files of their own.
    TheirPaper,
}

struct Folder {
    path: PathBuf,
    within: Within,
    held: Option<File>,
    /// What the engine wrote, once it has ended.
    written: Option<Vec<Written>>,
}

impl Folder {
    fn new(among: &Path, within: Within) -> Done<Self> {
        let mut number = 0_u32;
        let path = loop {
            let path = among.join(format!("{NAME}{}-{number}", std::process::id()));
            match fs::create_dir(&path) {
                Ok(()) => break path,
                Err(error) if error.kind() == ErrorKind::AlreadyExists => number += 1,
                Err(error) => return Err(error),
            }
        };
        let mut folder = Self { path, within, held: None, written: None };
        folder.held = Some(alone(&folder.path.join(HELD), true)?);
        Ok(folder)
    }

    /// Notes what the engine wrote. It has ended.
    fn note(&mut self) -> Done<()> {
        let all = Which::ALL.iter().filter_map(|one| Written::of(&one.within(&self.path)));
        let written: Vec<_> = all.collect();
        if let Some(held) = &mut self.held {
            held.set_len(0)?;
            held.rewind()?;
            serde_json::to_writer(held, &written)?;
        }
        self.written = Some(written);
        Ok(())
    }

    /// Whether this one of it is the app's own. What the engine is writing still is.
    fn has(&self, file: &Path) -> bool {
        match &self.written {
            Some(written) => is_as(written, file),
            None => Which::ALL.iter().any(|one| one.within(&self.path) == file),
        }
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        self.held = None;
        // What cannot be removed now is nobody's from here on, and goes at a later audit or start.
        let _ = clear(&self.path, self.within);
    }
}

/// What is noted in a folder, or `None` where nobody's own file is there to be read.
fn noted(folder: &Path) -> Option<Vec<Written>> {
    let held = fs::read(folder.join(HELD)).ok()?;
    // Where its app ended before the engine did, nothing is.
    Some(serde_json::from_slice(&held).unwrap_or_default())
}

/// Whether a file is as it was noted.
fn is_as(written: &[Written], file: &Path) -> bool {
    Written::of(file).is_some_and(|now| written.contains(&now))
}

/// Removes a folder, and last the file that says whose it is: while another program has one of the
/// others open, the folder stays, and can be removed later. In the folder of somebody else's paper what
/// is not as it was noted stays, and is the person's from then on.
fn clear(folder: &Path, within: Within) -> Done<()> {
    let written = noted(folder).unwrap_or_default();
    for one in fs::read_dir(folder)? {
        let file = one?.path();
        let goes = within == Within::Temporary || is_as(&written, &file);
        if goes && !file.ends_with(HELD) {
            fs::remove_file(file)?;
        }
    }
    if within == Within::Temporary {
        return fs::remove_dir_all(folder);
    }
    fs::remove_file(folder.join(HELD))?;
    // This removes an empty folder, and no other.
    let _ = fs::remove_dir(folder);
    Ok(())
}

/// Whether this is a folder that the app made for an audit. A link leads to what is another's.
fn is_ours(one: &DirEntry) -> bool {
    one.file_name().to_string_lossy().starts_with(NAME)
        && one.file_type().is_ok_and(|kind| kind.is_dir())
}

/// Opens a file that no other program can open meanwhile.
fn alone(file: &Path, new: bool) -> Done<File> {
    OpenOptions::new().write(true).create_new(new).share_mode(0).open(file)
}

/// Removes the folders that apps which have ended left among the computer's temporary files.
pub fn tidy() {
    sweep(&std::env::temp_dir(), Within::Temporary, SystemTime::now());
}

fn sweep(among: &Path, within: Within, now: SystemTime) {
    let Ok(all) = fs::read_dir(among) else { return };
    for one in all.flatten().filter(is_ours) {
        let folder = one.path();
        // Closed again at once, or it would be in the way.
        match alone(&folder.join(HELD), false).map(drop) {
            Ok(()) => {
                let _ = clear(&folder, within);
            }
            // This removes an empty folder, and no other.
            Err(error) if error.kind() == ErrorKind::NotFound && is_old(&one, now) => {
                let _ = fs::remove_dir(folder);
            }
            Err(_) => {}
        }
    }
}

fn is_old(folder: &DirEntry, now: SystemTime) -> bool {
    let changed = folder.metadata().and_then(|about| about.modified());
    changed.is_ok_and(|then| now.duration_since(then).is_ok_and(|age| age > BEING_MADE))
}

/// The folder of the last audit.
#[derive(Default)]
pub struct AuditFiles(Mutex<Option<Folder>>);

impl AuditFiles {
    fn folder(&self) -> MutexGuard<'_, Option<Folder>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn make(&self, among: &Path, within: Within) -> Done<Places> {
        let mut last = self.folder();
        *last = None;
        sweep(among, within, SystemTime::now());
        let folder = last.insert(Folder::new(among, within)?);
        Ok(Places {
            report: Which::Report.within(&folder.path),
            commented: Which::Commented.within(&folder.path),
            cited: Which::Cited.within(&folder.path),
            draft: Which::Draft.within(&folder.path),
        })
    }

    fn copy(&self, which: Which, to: &Path) -> Done<()> {
        let last = self.folder();
        let folder = last.as_ref().ok_or_else(|| Error::from(ErrorKind::NotFound))?;
        fs::copy(which.within(&folder.path), to).map(|_| ())
    }

    /// Notes what the engine wrote.
    fn note(&self) -> Done<()> {
        self.folder().as_mut().map_or(Ok(()), Folder::note)
    }

    /// The app's own files in the folder of a paper, by their paths from it. What another app has there
    /// is not among them: nothing here can tell which the person wrote in.
    fn ours(&self, paper: &Path) -> Vec<String> {
        let last = self.folder();
        let Ok(all) = fs::read_dir(paper) else { return Vec::new() };
        let mut ours = Vec::new();
        for one in all.flatten().filter(is_ours) {
            let folder = one.path();
            let own = last.as_ref().filter(|last| last.path == folder);
            let written = if own.is_some() { Some(Vec::new()) } else { noted(&folder) };
            let (Some(written), Ok(files)) = (written, fs::read_dir(&folder)) else { continue };
            for file in files.flatten() {
                let path = file.path();
                let is_one = own.map_or_else(|| is_as(&written, &path), |own| own.has(&path));
                if is_one || file.file_name() == HELD {
                    let [folder, file] = [one.file_name(), file.file_name()];
                    ours.push(format!("{}/{}", folder.to_string_lossy(), file.to_string_lossy()));
                }
            }
        }
        ours
    }

    /// Removes the folder, when the app ends.
    pub fn finish(&self) {
        *self.folder() = None;
    }
}

/// The name of a file, with its ending, and nothing of a place.
fn proposed(name: &str, ending: &str) -> String {
    let name = name.rsplit(['\\', '/', ':']).next().unwrap_or_default();
    format!("{name}.{ending}")
}

/// The marked folder that the window names: it can have a folder made in no other.
fn theirs(folder: &Path) -> Done<PathBuf> {
    theirs::marked(folder).ok_or_else(|| Error::from(ErrorKind::NotFound))
}

/// Makes a folder for the next audit, and says where in it the engine is to write each file. `theirs`
/// is the folder of the paper, where somebody else wrote it.
#[tauri::command(async)]
pub fn audit_files_new(
    files: State<'_, AuditFiles>,
    theirs: Option<PathBuf>,
) -> Result<Places, Fault> {
    let made = match theirs {
        Some(folder) => {
            self::theirs(&folder).and_then(|folder| files.make(&folder, Within::TheirPaper))
        }
        None => files.make(&std::env::temp_dir(), Within::Temporary),
    };
    made.map_err(|error| Fault::new("no-folder", Some(error.to_string())))
}

/// Notes what the engine wrote there, once it has ended. Where that cannot be noted, those of somebody
/// else's paper stay until it is deleted.
#[tauri::command(async)]
pub fn audit_files_note(files: State<'_, AuditFiles>) {
    let _ = files.note();
}

/// Those in the folder of somebody else's paper that are the app's own, and go with no word.
#[tauri::command(async)]
pub fn audit_files_ours(files: State<'_, AuditFiles>, theirs: PathBuf) -> Vec<String> {
    self::theirs(&theirs).map(|folder| files.ours(&folder)).unwrap_or_default()
}

/// Removes them, as the paper somebody else wrote is about to be deleted: what the app has there is not
/// the person's to be asked about. What cannot be removed is, as is what the person wrote, and both are
/// in the engine's list.
#[tauri::command(async)]
pub fn audit_files_drop(files: State<'_, AuditFiles>, theirs: PathBuf) {
    files.finish();
    if let Ok(folder) = self::theirs(&theirs) {
        sweep(&folder, Within::TheirPaper, SystemTime::now());
    }
}

fn not_saved(why: impl ToString) -> Fault {
    Fault::new("not-saved", Some(why.to_string()))
}

/// Saves a copy of one, and has the start of the person's own report opened where it is now. That one is
/// saved, whether or not it is opened.
fn save(
    files: &AuditFiles,
    which: Which,
    to: &Path,
    open: impl FnOnce(PathBuf) -> Result<(), Fault>,
) -> Result<(), Fault> {
    files.copy(which, to).map_err(not_saved)?;
    if !matches!(which, Which::Draft) {
        return Ok(());
    }
    open(to.to_path_buf()).map_err(|fault| Fault::new("not-opened", fault.quoted))
}

/// Has Windows ask where a copy of one goes, under the name proposed, and gives whether the person
/// chose a place. It begins in the folder of the paper, where somebody else wrote it. The start of a
/// report is opened there.
#[tauri::command(async)]
pub fn audit_file_save(
    window: WebviewWindow,
    files: State<'_, AuditFiles>,
    which: Which,
    name: String,
    theirs: Option<PathBuf>,
) -> Result<bool, Fault> {
    let ending = which.ending();
    let mut ask = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_file_name(proposed(&name, ending))
        .add_filter(ending, &[ending]);
    if let Some(folder) = theirs {
        ask = ask.set_directory(folder);
    }
    let Some(place) = ask.blocking_save_file() else { return Ok(false) };
    let to = place.into_path().map_err(not_saved)?;
    save(&files, which, &to, documents::document_open)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::process::Command;

    use serde_json::Value;

    use super::*;

    /// A folder of one test's own, in place of the computer's temporary one.
    struct Among(PathBuf);

    impl Among {
        fn new(test: &str) -> Self {
            let name = format!("manuscript-guard-test-{}-{test}", std::process::id());
            let path = std::env::temp_dir().join(name);
            fs::create_dir(&path).unwrap();
            Self(path)
        }

        fn holds(&self) -> usize {
            fs::read_dir(&self.0).unwrap().count()
        }
    }

    impl Drop for Among {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn an_audit_has_a_folder_of_its_own_where_none_of_its_files_is_yet() {
        let among = Among::new("own");
        let files = AuditFiles::default();
        let places = files.make(&among.0, Within::Temporary).unwrap();
        for place in [&places.report, &places.commented, &places.cited, &places.draft] {
            assert!(place.parent().unwrap().is_dir());
            assert!(!place.exists());
        }
        assert_eq!(places.report.extension().unwrap(), "pdf");
        assert_eq!(places.commented.extension().unwrap(), "docx");
        assert_eq!(places.cited.extension().unwrap(), "html");
        assert_eq!(places.draft.extension().unwrap(), "docx");
        // Two of them are Word files, and neither is written over the other.
        assert_ne!(places.draft, places.commented);
    }

    #[test]
    fn each_file_is_saved_under_the_name_the_page_has_for_it() {
        let among = Among::new("each");
        let files = AuditFiles::default();
        let places =
            serde_json::to_value(files.make(&among.0, Within::Temporary).unwrap()).unwrap();
        for name in ["report", "commented", "cited", "draft"] {
            fs::write(places[name].as_str().unwrap(), name).unwrap();
        }
        for name in ["report", "commented", "cited", "draft"] {
            let which: Which = serde_json::from_value(Value::from(name)).unwrap();
            let to = among.0.join("saved").with_extension(which.ending());
            files.copy(which, &to).unwrap();
            assert_eq!(fs::read_to_string(&to).unwrap(), name);
        }
    }

    #[test]
    fn a_copy_is_saved_over_what_the_person_named_and_the_file_stays() {
        let among = Among::new("copy");
        let files = AuditFiles::default();
        let places = files.make(&among.0, Within::Temporary).unwrap();
        fs::write(&places.report, "what was found").unwrap();
        let to = among.0.join("論文 - audit.pdf");
        fs::write(&to, "an older one, which is longer").unwrap();
        files.copy(Which::Report, &to).unwrap();
        assert_eq!(fs::read_to_string(&to).unwrap(), "what was found");
        assert!(places.report.exists());
    }

    #[test]
    fn a_file_that_was_not_written_is_not_said_to_be_saved() {
        let among = Among::new("unwritten");
        let to = among.0.join("copy.docx");
        let files = AuditFiles::default();
        assert!(files.copy(Which::Commented, &to).is_err());
        files.make(&among.0, Within::Temporary).unwrap();
        assert!(files.copy(Which::Commented, &to).is_err());
        assert!(!to.exists());
    }

    /// Saves one under this name, and gives how it went and what was opened.
    fn saved(
        files: &AuditFiles,
        which: Which,
        to: &Path,
        opens: Result<(), Fault>,
    ) -> (Result<(), Fault>, Vec<PathBuf>) {
        let mut opened = Vec::new();
        let went = save(files, which, to, |path| {
            // It is there by then.
            assert!(path.is_file());
            opened.push(path);
            opens
        });
        (went, opened)
    }

    #[test]
    fn the_start_of_a_report_is_opened_where_it_was_saved_and_nothing_else_is() {
        let among = Among::new("opened");
        let files = AuditFiles::default();
        let places = files.make(&among.0, Within::Temporary).unwrap();
        write_all(&places);
        for which in Which::ALL {
            let to = among.0.join("論文").with_extension(which.ending());
            let (went, opened) = saved(&files, which, &to, Ok(()));
            assert!(went.is_ok());
            let is_draft = matches!(which, Which::Draft);
            assert_eq!(opened, if is_draft { vec![to] } else { vec![] }, "{which:?}");
        }
    }

    #[test]
    fn a_report_that_was_not_saved_is_not_opened_and_one_that_was_not_opened_is_saved() {
        let among = Among::new("not-opened");
        let files = AuditFiles::default();
        let places = files.make(&among.0, Within::Temporary).unwrap();
        let to = among.0.join("my report.docx");
        let (went, opened) = saved(&files, Which::Draft, &to, Ok(()));
        assert_eq!(went.unwrap_err().code, "not-saved");
        assert!(opened.is_empty());
        fs::write(&places.draft, "what was found").unwrap();
        let none = Err(Fault::new("another-code", Some("no program opens it".into())));
        let (went, _) = saved(&files, Which::Draft, &to, none);
        let fault = went.unwrap_err();
        assert_eq!(fault.code, "not-opened");
        assert_eq!(fault.quoted.as_deref(), Some("no program opens it"));
        assert_eq!(fs::read_to_string(&to).unwrap(), "what was found");
    }

    #[test]
    fn what_an_audit_wrote_goes_at_the_next_one_and_when_the_app_ends() {
        let among = Among::new("goes");
        let files = AuditFiles::default();
        let first = files.make(&among.0, Within::Temporary).unwrap();
        fs::write(&first.report, "the first").unwrap();
        let second = files.make(&among.0, Within::Temporary).unwrap();
        fs::write(&second.report, "the second").unwrap();
        assert_eq!(among.holds(), 1);
        assert_eq!(fs::read_to_string(&second.report).unwrap(), "the second");
        files.finish();
        assert_eq!(among.holds(), 0);
    }

    #[test]
    fn what_a_crash_left_goes_and_what_another_app_uses_stays() {
        let among = Among::new("crash");
        let crashed = among.0.join(format!("{NAME}0-0"));
        fs::create_dir(&crashed).unwrap();
        fs::write(crashed.join(HELD), "").unwrap();
        fs::write(crashed.join("audit.docx"), "a paper").unwrap();
        let not_ours = among.0.join("a-folder-of-another-program");
        fs::create_dir(&not_ours).unwrap();
        fs::write(not_ours.join(HELD), "").unwrap();
        let other = AuditFiles::default();
        let theirs = other.make(&among.0, Within::Temporary).unwrap();
        assert!(!crashed.exists());
        fs::write(&theirs.report, "in use").unwrap();
        AuditFiles::default().make(&among.0, Within::Temporary).unwrap();
        assert_eq!(fs::read_to_string(&theirs.report).unwrap(), "in use");
        assert!(not_ours.exists());
    }

    #[test]
    fn a_file_another_program_has_open_goes_at_a_later_audit() {
        let among = Among::new("open");
        let files = AuditFiles::default();
        let places = files.make(&among.0, Within::Temporary).unwrap();
        // Named to come after the file that says whose the folder is.
        let last = places.report.with_file_name("zzz.docx");
        let open = alone(&last, true).unwrap();
        files.finish();
        assert!(last.exists());
        drop(open);
        files.make(&among.0, Within::Temporary).unwrap();
        assert!(!last.exists());
        assert_eq!(among.holds(), 1);
    }

    #[test]
    fn of_somebody_elses_paper_they_are_in_its_own_folder_and_in_no_other() {
        let among = Among::new("theirs");
        assert!(theirs(&among.0).is_err());
        assert!(theirs(Path::new("")).is_err());
        fs::write(among.0.join(theirs::MARK), "").unwrap();
        let version = among.0.join("version-1");
        fs::create_dir(&version).unwrap();
        // The folder itself, whatever in it the window names.
        assert_eq!(theirs(&version).unwrap(), among.0);
        let files = AuditFiles::default();
        let places = files.make(&theirs(&among.0).unwrap(), Within::TheirPaper).unwrap();
        assert!(places.report.starts_with(&among.0));
        fs::write(&places.report, "what was found").unwrap();
        files.note().unwrap();
        files.finish();
        // The mark and the paper stay.
        assert_eq!(among.holds(), 2);
    }

    /// Writes all four as the engine does, and gives the names of what is then in the folder.
    fn write_all(places: &Places) -> Vec<String> {
        for place in [&places.report, &places.commented, &places.cited, &places.draft] {
            fs::write(place, "what was found").unwrap();
        }
        held_with(places)
    }

    fn held_with(places: &Places) -> Vec<String> {
        let Ok(all) = fs::read_dir(places.report.parent().unwrap()) else { return Vec::new() };
        let mut names: Vec<_> =
            all.map(|one| one.unwrap().file_name().into_string().unwrap()).collect();
        names.sort();
        names
    }

    #[test]
    fn what_the_person_wrote_beside_somebody_elses_paper_stays_and_the_rest_goes() {
        type End = fn(&AuditFiles, &Path);
        let ends: [(&str, End); 3] = [
            ("the app closes", |files, _| files.finish()),
            ("another audit begins", |files, paper| {
                files.make(paper, Within::TheirPaper).unwrap();
            }),
            ("the app crashed, and the next audit of it begins", |files, paper| {
                // Windows closes the file, and nothing of the app's own is run.
                files.folder().as_mut().unwrap().held = None;
                AuditFiles::default().make(paper, Within::TheirPaper).unwrap();
            }),
        ];
        for (at, (says, end)) in ends.into_iter().enumerate() {
            let among = Among::new(&format!("wrote-{at}"));
            let files = AuditFiles::default();
            let places = files.make(&among.0, Within::TheirPaper).unwrap();
            assert_eq!(write_all(&places).len(), 5);
            files.note().unwrap();
            fs::write(&places.draft, "what was found, and my own judgement of it").unwrap();
            let own = places.draft.with_file_name("notes.txt");
            fs::write(&own, "mine").unwrap();
            end(&files, &among.0);
            assert_eq!(held_with(&places), ["draft.docx", "notes.txt"], "{says}");
            let kept = fs::read_to_string(&places.draft).unwrap();
            assert!(kept.ends_with("my own judgement of it"), "{says}");
            // It is the person's folder from here on, whatever the app does there.
            files.finish();
            sweep(&among.0, Within::TheirPaper, SystemTime::now() + BEING_MADE * 2);
            assert_eq!(held_with(&places), ["draft.docx", "notes.txt"], "{says}");
        }
    }

    /// The same size, and another day: the person put a figure right.
    #[test]
    fn a_file_of_the_same_size_that_was_written_again_is_the_persons() {
        let among = Among::new("same-size");
        let files = AuditFiles::default();
        let places = files.make(&among.0, Within::TheirPaper).unwrap();
        write_all(&places);
        files.note().unwrap();
        let later = SystemTime::now() + Duration::from_secs(1);
        let draft = OpenOptions::new().write(true).open(&places.draft).unwrap();
        draft.set_modified(later).unwrap();
        drop(draft);
        files.finish();
        assert_eq!(held_with(&places), ["draft.docx"]);
    }

    #[test]
    fn where_nothing_was_noted_beside_somebody_elses_paper_all_of_it_stays() {
        let among = Among::new("not-noted");
        let files = AuditFiles::default();
        let places = files.make(&among.0, Within::TheirPaper).unwrap();
        write_all(&places);
        files.finish();
        assert_eq!(held_with(&places), ["audit.docx", "audit.html", "audit.pdf", "draft.docx"]);
        assert!(files.ours(&among.0).is_empty());
    }

    #[test]
    fn what_is_the_apps_own_beside_somebody_elses_paper_is_told_from_what_is_not() {
        let among = Among::new("ours");
        let files = AuditFiles::default();
        let places = files.make(&among.0, Within::TheirPaper).unwrap();
        let folder = places.report.parent().unwrap().file_name().unwrap().to_str().unwrap();
        let ours = |files: &AuditFiles| {
            let mut ours = files.ours(&among.0);
            ours.sort();
            ours
        };
        let of = |names: &[&str]| -> Vec<_> {
            names.iter().map(|one| format!("{folder}/{one}")).collect()
        };
        write_all(&places);
        let own = places.draft.with_file_name("notes.txt");
        fs::write(&own, "mine").unwrap();
        let all = ["audit.docx", "audit.html", "audit.pdf", "draft.docx", "in-use"];
        // While the engine writes them, and once they are noted.
        assert_eq!(ours(&files), of(&all));
        files.note().unwrap();
        assert_eq!(ours(&files), of(&all));
        // Another window cannot tell, and says so of none.
        assert!(AuditFiles::default().ours(&among.0).is_empty());
        fs::write(&places.draft, "what was found, and my own judgement of it").unwrap();
        let but_the_draft = of(&["audit.docx", "audit.html", "audit.pdf", "in-use"]);
        assert_eq!(ours(&files), but_the_draft);
        // The same of a folder that a crash left.
        files.folder().as_mut().unwrap().held = None;
        assert_eq!(ours(&AuditFiles::default()), but_the_draft);
    }

    #[test]
    fn a_folder_another_app_is_making_stays() {
        let among = Among::new("making");
        let making = among.0.join(format!("{NAME}0-0"));
        fs::create_dir(&making).unwrap();
        sweep(&among.0, Within::Temporary, SystemTime::now());
        assert!(making.exists());
    }

    /// An app can crash after it made the folder and before it took it.
    #[test]
    fn an_empty_folder_that_is_nobodys_goes_once_it_is_old() {
        let among = Among::new("empty");
        let [empty, full] = ["0-0", "0-1"].map(|one| among.0.join(format!("{NAME}{one}")));
        for one in [&empty, &full] {
            fs::create_dir(one).unwrap();
        }
        fs::write(full.join("a-file"), "whose it is, nothing says").unwrap();
        sweep(&among.0, Within::Temporary, SystemTime::now() + BEING_MADE * 2);
        assert!(!empty.exists());
        assert!(full.join("a-file").exists());
    }

    #[test]
    fn a_link_that_has_the_name_of_our_folders_is_not_followed() {
        let among = Among::new("link");
        let elsewhere = among.0.join("a-folder-of-another-program");
        fs::create_dir(&elsewhere).unwrap();
        for one in [HELD, "paper.docx"] {
            fs::write(elsewhere.join(one), "theirs").unwrap();
        }
        let link = among.0.join(format!("{NAME}0-0"));
        let mut made = Command::new("cmd");
        made.args(["/c", "mklink", "/J"]).arg(&link).arg(&elsewhere);
        assert!(made.output().unwrap().status.success());
        assert!(link.join(HELD).exists());
        sweep(&among.0, Within::Temporary, SystemTime::now());
        assert!(elsewhere.join("paper.docx").exists());
        assert!(elsewhere.join(HELD).exists());
        fs::remove_dir(&link).unwrap();
    }

    #[test]
    fn the_name_proposed_is_a_name_and_never_a_place() {
        assert_eq!(proposed("論文 v1.2 - audit", "pdf"), "論文 v1.2 - audit.pdf");
        for place in ["C:\\papers\\one", "../one", "C:one", "\\\\server\\share\\one", "one"] {
            assert_eq!(proposed(place, "docx"), "one.docx");
        }
    }

    #[test]
    fn each_code_has_its_words() {
        let words: Value = serde_json::from_str(include_str!("../../locales/en/app.json")).unwrap();
        let source = include_str!("audit_files.rs").split("mod tests").next().unwrap();
        let codes: Vec<_> = source.split("Fault::new(\"").skip(1).collect();
        assert_eq!(codes.len(), 3);
        for code in codes.iter().map(|rest| rest.split('"').next().unwrap()) {
            assert!(words["audit"]["faults"][code].is_string(), "{code}");
        }
    }
}
