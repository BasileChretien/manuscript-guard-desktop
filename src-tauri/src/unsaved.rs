//! The safety copy of text that is typed and not saved yet, in the app's own folder, so that a crash
//! costs no more than the last seconds of it. There is one for each file of a paper, with the digest
//! of the file it was typed on: whether that file is still the same is the engine's to say.
//!
//! The window says when a copy is made and when it goes. It never names a place: the shell calls each
//! file by a digest of the paper's folder and the file's name.

use std::collections::BTreeSet;
use std::fs::{self, File, OpenOptions};
use std::io::{ErrorKind, Result as Done, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use engine_host::Fault;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, State};

use crate::settings;

const FOLDER: &str = "unsaved";
/// How the name of a copy ends: of one in its place, of a newer one that could not be put there yet, and
/// of one that is being written. The last is the newest there is, where the app ended once it was whole.
const WHOLE: &str = "json";
const NEW: &str = "new";
const HALF: &str = "half";

/// Lets one part of the app at a time read or write the copies.
#[derive(Default)]
pub struct Unsaved(Mutex<()>);

impl Unsaved {
    /// Held while the copies are read or written, or the versions not taken (`aside`).
    pub fn turn(&self) -> MutexGuard<'_, ()> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// The text of a file as it stands in the window.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Typed {
    /// The folder of the paper, and the file as the engine names it there.
    pub project: String,
    pub file: String,
    /// What the engine gave as the digest of the file when it was read.
    digest: String,
    text: String,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Copy {
    #[serde(flatten)]
    typed: Typed,
    /// When it was made, in milliseconds since 1970.
    kept: u64,
}

#[derive(Debug, Default, Serialize)]
pub struct Held {
    copies: Vec<Copy>,
    /// How many there are that cannot be read. They are left where they are.
    unread: usize,
}

/// Every copy there is, of every paper: one whose folder was moved is still somebody's text.
#[tauri::command(async)]
pub fn unsaved_held(app: AppHandle, unsaved: State<'_, Unsaved>) -> Result<Held, Fault> {
    let _turn = unsaved.turn();
    held(&folder(&app)?).map_err(not_kept)
}

/// Keeps this text, in the place of what was kept of the same file.
#[tauri::command(async)]
pub fn unsaved_keep(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    typed: Typed,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    keep(&folder(&app)?, &Copy { typed, kept: now() }).map_err(not_kept)
}

/// The text was saved, or the person wants none of it.
#[tauri::command(async)]
pub fn unsaved_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
    file: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove(&called(&folder(&app)?, &project, &file)).map_err(not_kept)
}

fn folder(app: &AppHandle) -> Result<PathBuf, Fault> {
    Ok(settings::folder(app)?.join(FOLDER))
}

/// Now, in milliseconds since 1970.
pub fn now() -> u64 {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    u64::try_from(now.as_millis()).unwrap_or(u64::MAX)
}

pub fn not_kept(why: impl ToString) -> Fault {
    Fault::new("not-kept", Some(why.to_string()))
}

/// Where the copy of this file is. It is the same one however the paths are written: Windows takes
/// capitals and small letters for the same, and both slashes.
pub fn called(folder: &Path, project: &str, file: &str) -> PathBuf {
    let plain = |path: &str| path.replace('/', "\\").trim_end_matches('\\').to_lowercase();
    // No path holds this character, so no two pairs give the same.
    let digest = Sha256::digest(format!("{}\0{}", plain(project), plain(file)));
    let name: Vec<String> = digest.iter().map(|byte| format!("{byte:02x}")).collect();
    folder.join(name.concat()).with_extension(WHOLE)
}

fn held(folder: &Path) -> Done<Held> {
    let mut held = Held::default();
    let files = match fs::read_dir(folder) {
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(held),
        files => files?,
    };
    let mut places = BTreeSet::new();
    for file in files {
        let path = file?.path();
        if [HALF, NEW, WHOLE].iter().any(|ends| path.extension().is_some_and(|its| its == *ends)) {
            places.insert(path.with_extension(WHOLE));
        }
    }
    for path in places {
        // From the newest to the oldest, up to the first that is whole.
        for ending in [HALF, NEW, WHOLE] {
            let at = path.with_extension(ending);
            match read(&at) {
                Ok(Some(copy)) => {
                    // Where another program has the older one still, it stays where it is.
                    let _ = put(&path, ending);
                    held.copies.push(copy);
                    break;
                }
                // The app ended while it wrote this one.
                Ok(None) if ending == HALF => drop(fs::remove_file(&at)),
                Err(error) if error.kind() == ErrorKind::NotFound => {}
                // An older one may be given, and that there is this one is said. Another program has it,
                // or this app where it runs a second time.
                _ => held.unread += 1,
            }
        }
    }
    Ok(held)
}

/// The copy in this file, or `None` where the file is not a whole one.
fn read(path: &Path) -> Done<Option<Copy>> {
    Ok(serde_json::from_slice(&fs::read(path)?).ok())
}

/// Writes beside the copy and puts that in its place once it is on the disk, so that one of them is
/// whole however the app or the computer ends. One that could not be put there the last time is the
/// newest until this one is whole, so it is not the one that is written over.
fn keep(folder: &Path, copy: &Copy) -> Done<()> {
    fs::create_dir_all(folder)?;
    let path = called(folder, &copy.typed.project, &copy.typed.file);
    let mut file = alone(&path.with_extension(HALF))?;
    file.write_all(&serde_json::to_vec(copy)?)?;
    file.sync_all()?;
    drop(file);
    put(&path, HALF)
}

/// Puts a whole copy in its place from where it is, by way of what lies between, so that nothing older
/// is left there.
fn put(path: &Path, from: &str) -> Done<()> {
    let new = path.with_extension(NEW);
    if from == HALF {
        fs::rename(path.with_extension(HALF), &new)?;
    }
    if from == WHOLE { Ok(()) } else { fs::rename(new, path) }
}

/// Begins a file that no other program can write or remove while it is open, this app among them where
/// it runs a second time.
fn alone(path: &Path) -> Done<File> {
    OpenOptions::new().write(true).create(true).truncate(true).share_mode(0).open(path)
}

/// The copy goes, and then those that could not be put in its place: where one of them cannot go yet,
/// what stays is the newest.
fn remove(path: &Path) -> Done<()> {
    for path in [path, &path.with_extension(NEW), &path.with_extension(HALF)] {
        match fs::remove_file(path) {
            Err(error) if error.kind() != ErrorKind::NotFound => return Err(error),
            _ => {}
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use serde_json::{Value, json};
    use tempfile::{TempDir, tempdir};

    use super::*;

    /// A folder of the test's own, and in it that of the copies, not made yet.
    fn own() -> (TempDir, PathBuf) {
        let own = tempdir().unwrap();
        let folder = own.path().join(FOLDER);
        (own, folder)
    }

    fn copy(project: &str, file: &str, text: &str) -> Copy {
        let [project, file, text] = [project, file, text].map(String::from);
        Copy { typed: Typed { project, file, digest: "d1".into(), text }, kept: 1_798_329_600_000 }
    }

    /// The texts that are held, in the order of the alphabet.
    fn texts(folder: &Path) -> Vec<String> {
        let mut texts: Vec<_> =
            held(folder).unwrap().copies.into_iter().map(|copy| copy.typed.text).collect();
        texts.sort();
        texts
    }

    #[test]
    fn what_was_typed_is_there_at_the_next_start_with_the_file_it_was_typed_on() {
        let (_own, folder) = own();
        assert!(held(&folder).unwrap().copies.is_empty());
        let typed = "# 結果\r\n\nOf 120 patients, {{results.improved}} improved.\u{2028} 😀";
        keep(&folder, &copy("C:\\papers\\論文", "manuscript/main.md", typed)).unwrap();
        let told = serde_json::to_value(held(&folder).unwrap()).unwrap();
        let one = json!({
            "project": "C:\\papers\\論文",
            "file": "manuscript/main.md",
            "digest": "d1",
            "text": typed,
            "kept": 1_798_329_600_000_u64,
        });
        assert_eq!(told, json!({ "copies": [one], "unread": 0 }));
        // Nothing is left beside it.
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
    }

    #[test]
    fn the_last_text_of_a_file_takes_the_place_of_the_one_before() {
        let (_own, folder) = own();
        keep(&folder, &copy("C:\\papers\\one", "main.md", "first")).unwrap();
        keep(&folder, &copy("c:/Papers/one/", "Main.md", "second")).unwrap();
        assert_eq!(texts(&folder), ["second"]);
        // Another file, and the same one of another paper, have their own.
        keep(&folder, &copy("C:\\papers\\one", "supplement.md", "third")).unwrap();
        keep(&folder, &copy("C:\\papers\\two", "main.md", "fourth")).unwrap();
        // The two names are one after the other here, and are still told apart.
        keep(&folder, &copy("C:\\papers\\tw", "omain.md", "fifth")).unwrap();
        assert_eq!(texts(&folder), ["fifth", "fourth", "second", "third"]);
    }

    #[test]
    fn a_copy_that_is_dropped_goes_and_the_others_stay() {
        let (_own, folder) = own();
        keep(&folder, &copy("C:\\one", "main.md", "saved")).unwrap();
        keep(&folder, &copy("C:\\one", "supplement.md", "not saved")).unwrap();
        remove(&called(&folder, "C:\\one", "main.md")).unwrap();
        assert_eq!(texts(&folder), ["not saved"]);
        // There is none any more, and that is what was asked for.
        remove(&called(&folder, "C:\\one", "main.md")).unwrap();
    }

    #[test]
    fn a_copy_that_cannot_be_read_is_counted_left_and_hides_no_other() {
        let (_own, folder) = own();
        keep(&folder, &copy("C:\\one", "main.md", "whole")).unwrap();
        let damaged = folder.join("damaged").with_extension(WHOLE);
        fs::write(&damaged, r#"{ "project": "C:\\one", "te"#).unwrap();
        assert_eq!(texts(&folder), ["whole"]);
        assert_eq!(held(&folder).unwrap().unread, 1);
        assert!(damaged.exists());
    }

    #[test]
    fn one_that_was_being_written_when_the_app_ended_goes_and_the_one_before_it_is_whole() {
        let (_own, folder) = own();
        keep(&folder, &copy("C:\\one", "main.md", "ten seconds before")).unwrap();
        let half = called(&folder, "C:\\one", "main.md").with_extension(HALF);
        fs::write(&half, r#"{ "project": "C:\\one", "te"#).unwrap();
        let held = held(&folder).unwrap();
        assert_eq!((held.copies.len(), held.unread), (1, 0));
        assert_eq!(texts(&folder), ["ten seconds before"]);
        assert!(!half.exists());
    }

    // What another program that has a file open lets the others do with it.
    const READ_IT: u32 = 1;
    const REMOVE_IT: u32 = 4;

    fn open_elsewhere(path: &Path, others_may: u32) -> File {
        OpenOptions::new().read(true).share_mode(others_may).open(path).unwrap()
    }

    #[test]
    fn one_that_could_not_be_put_in_its_place_is_the_one_that_is_there_at_the_next_start() {
        let (_own, folder) = own();
        keep(&folder, &copy("C:\\one", "main.md", "old")).unwrap();
        let backup = open_elsewhere(&called(&folder, "C:\\one", "main.md"), READ_IT);
        assert!(keep(&folder, &copy("C:\\one", "main.md", "newest")).is_err());
        // Also while the other program still has the old one.
        assert_eq!(texts(&folder), ["newest"]);
        drop(backup);
        assert_eq!(texts(&folder), ["newest"]);
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
    }

    #[test]
    fn one_that_cannot_be_read_at_that_moment_is_not_taken_for_half_a_one() {
        let (_own, folder) = own();
        let path = called(&folder, "C:\\one", "main.md");
        keep(&folder, &copy("C:\\one", "main.md", "old")).unwrap();
        let backup = open_elsewhere(&path, READ_IT);
        assert!(keep(&folder, &copy("C:\\one", "main.md", "newest")).is_err());
        drop(backup);
        let scanner = open_elsewhere(&path.with_extension(NEW), REMOVE_IT);
        assert_eq!(texts(&folder), ["old"]);
        // Nobody is to take the old one back without being told that there is another.
        assert_eq!(held(&folder).unwrap().unread, 1);
        drop(scanner);
        assert_eq!(texts(&folder), ["newest"]);
        assert_eq!(held(&folder).unwrap().unread, 0);
    }

    #[test]
    fn the_next_one_is_not_written_over_it() {
        let (_own, folder) = own();
        let path = called(&folder, "C:\\one", "main.md");
        keep(&folder, &copy("C:\\one", "main.md", "old")).unwrap();
        let _backup = open_elsewhere(&path, READ_IT);
        assert!(keep(&folder, &copy("C:\\one", "main.md", "newest")).is_err());
        // The app ends while it writes the next one.
        let half = path.with_extension(HALF);
        fs::write(&half, r#"{ "project": "C:\\one", "te"#).unwrap();
        assert_eq!(texts(&folder), ["newest"]);
        assert!(!half.exists());
        // And the next one cannot be written at all.
        let _other = alone(&half).unwrap();
        assert!(keep(&folder, &copy("C:\\one", "main.md", "later")).is_err());
        assert_eq!(texts(&folder), ["newest"]);
        assert_eq!(held(&folder).unwrap().unread, 1);
    }

    #[test]
    fn one_that_was_whole_when_the_app_ended_is_the_newest_wherever_it_is() {
        let (_own, folder) = own();
        let path = called(&folder, "C:\\one", "main.md");
        for (text, ending) in [("third", HALF), ("second", NEW), ("first", WHOLE)] {
            fs::create_dir_all(&folder).unwrap();
            let whole = serde_json::to_vec(&copy("C:\\one", "main.md", text)).unwrap();
            fs::write(path.with_extension(ending), whole).unwrap();
        }
        assert_eq!(texts(&folder), ["third"]);
        // It is in its place, and none of the others comes back.
        assert_eq!(texts(&folder), ["third"]);
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
    }

    #[test]
    fn a_drop_takes_that_one_away_too() {
        let (_own, folder) = own();
        let path = called(&folder, "C:\\one", "main.md");
        keep(&folder, &copy("C:\\one", "main.md", "old")).unwrap();
        let backup = open_elsewhere(&path, READ_IT);
        assert!(keep(&folder, &copy("C:\\one", "main.md", "newest")).is_err());
        // It cannot all go yet. What is left is the newest, not a text older than the one saved.
        assert!(remove(&path).is_err());
        assert_eq!(texts(&folder), ["newest"]);
        drop(backup);
        remove(&path).unwrap();
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 0);
        // So does one that was written, and no more, when the shell could not go on.
        fs::write(path.with_extension(HALF), "{}").unwrap();
        remove(&path).unwrap();
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 0);
    }

    #[test]
    fn where_it_cannot_be_kept_that_is_said_and_the_one_before_is_whole() {
        let (_own, folder) = own();
        keep(&folder, &copy("C:\\one", "main.md", "before")).unwrap();
        let half = called(&folder, "C:\\one", "main.md").with_extension(HALF);
        // The app runs a second time, and writes the same one.
        let other = alone(&half).unwrap();
        let why = keep(&folder, &copy("C:\\one", "main.md", "after")).map_err(not_kept);
        let told: Value = serde_json::to_value(why.err().unwrap()).unwrap();
        assert_eq!(told["code"], "not-kept");
        assert_eq!(texts(&folder), ["before"]);
        assert!(half.exists(), "what another app writes was taken from it");
        drop(other);
        keep(&folder, &copy("C:\\one", "main.md", "after")).unwrap();
        assert_eq!(texts(&folder), ["after"]);
    }

    #[test]
    fn no_name_leads_out_of_the_folder() {
        let (own, folder) = own();
        for file in ["..\\..\\main.md", "C:\\Windows\\main.md", "main.md:hidden", "NUL", ""] {
            keep(&folder, &copy("..\\..", file, file)).unwrap();
        }
        assert_eq!(texts(&folder).len(), 5);
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 5);
        assert_eq!(fs::read_dir(own.path()).unwrap().count(), 1);
    }
}
