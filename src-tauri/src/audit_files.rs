//! The files that go with an audit: its report as a PDF, the paper with its findings as Word comments,
//! each citation beside its sentence, and the start of a reviewer's own report, which a comparison of
//! two versions has too. The engine writes them as it reads, to a folder made here for that run alone.
//! The person saves a copy of one, and Windows asks them where: the window says which file, and never
//! names a place. The files hold what the paper says, so the folder goes when another audit begins and
//! when the app ends. One that a crash left goes when the app starts again. An empty one goes at the
//! first audit or start once it is a minute old: another app may be making it.
//!
//! Of a paper somebody else wrote the folder is made in that paper's own, which the engine marked, so
//! that nothing of it is anywhere else. One that a crash left there goes at the next audit of the paper,
//! or as the paper is about to be deleted.

use std::fs::{self, DirEntry, File, OpenOptions};
use std::io::{Error, ErrorKind, Result as Done};
use std::os::windows::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, SystemTime};

use engine_host::Fault;
use serde::{Deserialize, Serialize};
use tauri::{State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::theirs;

/// How the name of each folder begins.
const NAME: &str = "manuscript-guard-audit-";
/// A file that the app keeps open in its folder, for itself alone. Windows closes it when the app
/// ends, however it ends, so a folder is nobody's when its file can be opened. One without it is
/// being made, or was when its app crashed.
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
    fn ending(self) -> &'static str {
        match self {
            Self::Report => "pdf",
            Self::Commented => "docx",
            Self::Cited => "html",
            Self::Draft => "md",
        }
    }

    /// Two kinds can come to have one ending, so the draft has a name of its own.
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

struct Folder {
    path: PathBuf,
    held: Option<File>,
}

impl Folder {
    fn new(among: &Path) -> Done<Self> {
        let mut number = 0_u32;
        let path = loop {
            let path = among.join(format!("{NAME}{}-{number}", std::process::id()));
            match fs::create_dir(&path) {
                Ok(()) => break path,
                Err(error) if error.kind() == ErrorKind::AlreadyExists => number += 1,
                Err(error) => return Err(error),
            }
        };
        let mut folder = Self { path, held: None };
        folder.held = Some(alone(&folder.path.join(HELD), true)?);
        Ok(folder)
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        self.held = None;
        // What cannot be removed now is nobody's from here on, and goes at a later audit or start.
        let _ = clear(&self.path);
    }
}

/// Removes a folder, and last the file that says whose it is: while another program has one of the
/// others open, the folder stays, and can be removed later.
fn clear(folder: &Path) -> Done<()> {
    for one in fs::read_dir(folder)? {
        let one = one?;
        if one.file_name() != HELD {
            fs::remove_file(one.path())?;
        }
    }
    fs::remove_dir_all(folder)
}

/// Opens a file that no other program can open meanwhile.
fn alone(file: &Path, new: bool) -> Done<File> {
    OpenOptions::new().write(true).create_new(new).share_mode(0).open(file)
}

/// Removes the folders that apps which have ended left among the computer's temporary files.
pub fn tidy() {
    sweep(&std::env::temp_dir(), SystemTime::now());
}

fn sweep(among: &Path, now: SystemTime) {
    let Ok(all) = fs::read_dir(among) else { return };
    for one in all.flatten() {
        let ours = one.file_name().to_string_lossy().starts_with(NAME);
        // A link leads to what is another's.
        if !ours || !one.file_type().is_ok_and(|kind| kind.is_dir()) {
            continue;
        }
        let folder = one.path();
        // Closed again at once, or it would be in the way.
        match alone(&folder.join(HELD), false).map(drop) {
            Ok(()) => {
                let _ = clear(&folder);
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

    fn make(&self, among: &Path) -> Done<Places> {
        let mut last = self.folder();
        *last = None;
        sweep(among, SystemTime::now());
        let folder = last.insert(Folder::new(among)?);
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
    let among = theirs.map_or_else(|| Ok(std::env::temp_dir()), |folder| self::theirs(&folder));
    among
        .and_then(|among| files.make(&among))
        .map_err(|error| Fault::new("no-folder", Some(error.to_string())))
}

/// Removes them, as the paper somebody else wrote is about to be deleted: what the app has there is not
/// the person's to be asked about. What cannot be removed is, and is in the engine's list.
#[tauri::command(async)]
pub fn audit_files_drop(files: State<'_, AuditFiles>, theirs: PathBuf) {
    files.finish();
    if let Ok(folder) = self::theirs(&theirs) {
        sweep(&folder, SystemTime::now());
    }
}

/// Has Windows ask where a copy of one goes, under the name proposed, and gives whether the person
/// chose a place. It begins in the folder of the paper, where somebody else wrote it.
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
    let not_saved = |why: String| Fault::new("not-saved", Some(why));
    let to = place.into_path().map_err(|error| not_saved(error.to_string()))?;
    files.copy(which, &to).map_err(|error| not_saved(error.to_string()))?;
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
        let places = files.make(&among.0).unwrap();
        for place in [&places.report, &places.commented, &places.cited, &places.draft] {
            assert!(place.parent().unwrap().is_dir());
            assert!(!place.exists());
        }
        assert_eq!(places.report.extension().unwrap(), "pdf");
        assert_eq!(places.commented.extension().unwrap(), "docx");
        assert_eq!(places.cited.extension().unwrap(), "html");
        assert_eq!(places.draft.extension().unwrap(), "md");
    }

    #[test]
    fn each_file_is_saved_under_the_name_the_page_has_for_it() {
        let among = Among::new("each");
        let files = AuditFiles::default();
        let places = serde_json::to_value(files.make(&among.0).unwrap()).unwrap();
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
        let places = files.make(&among.0).unwrap();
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
        files.make(&among.0).unwrap();
        assert!(files.copy(Which::Commented, &to).is_err());
        assert!(!to.exists());
    }

    #[test]
    fn what_an_audit_wrote_goes_at_the_next_one_and_when_the_app_ends() {
        let among = Among::new("goes");
        let files = AuditFiles::default();
        let first = files.make(&among.0).unwrap();
        fs::write(&first.report, "the first").unwrap();
        let second = files.make(&among.0).unwrap();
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
        let theirs = other.make(&among.0).unwrap();
        assert!(!crashed.exists());
        fs::write(&theirs.report, "in use").unwrap();
        AuditFiles::default().make(&among.0).unwrap();
        assert_eq!(fs::read_to_string(&theirs.report).unwrap(), "in use");
        assert!(not_ours.exists());
    }

    #[test]
    fn a_file_another_program_has_open_goes_at_a_later_audit() {
        let among = Among::new("open");
        let files = AuditFiles::default();
        let places = files.make(&among.0).unwrap();
        // Named to come after the file that says whose the folder is.
        let last = places.report.with_file_name("zzz.docx");
        let open = alone(&last, true).unwrap();
        files.finish();
        assert!(last.exists());
        drop(open);
        files.make(&among.0).unwrap();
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
        let places = files.make(&theirs(&among.0).unwrap()).unwrap();
        assert!(places.report.starts_with(&among.0));
        fs::write(&places.report, "what was found").unwrap();
        files.finish();
        // The mark and the paper stay.
        assert_eq!(among.holds(), 2);
    }

    #[test]
    fn a_folder_another_app_is_making_stays() {
        let among = Among::new("making");
        let making = among.0.join(format!("{NAME}0-0"));
        fs::create_dir(&making).unwrap();
        sweep(&among.0, SystemTime::now());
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
        sweep(&among.0, SystemTime::now() + BEING_MADE * 2);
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
        sweep(&among.0, SystemTime::now());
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
        assert_eq!(codes.len(), 2);
        for code in codes.iter().map(|rest| rest.split('"').next().unwrap()) {
            assert!(words["audit"]["faults"][code].is_string(), "{code}");
        }
    }
}
