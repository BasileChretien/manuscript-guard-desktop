//! The safety copy of text that is typed and not saved yet, in the app's own folder, so that a crash
//! costs no more than the last seconds of it. There is one for each file of a paper, with the digest
//! of the file it was typed on: whether that file is still the same is the engine's to say.
//!
//! The window says when a copy is made and when it goes. It never names a place: the shell calls each
//! file by a digest of the paper's folder and the file's name.

use std::collections::BTreeMap;
use std::fs::{self, OpenOptions};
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
    pub digest: String,
    pub text: String,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Copy {
    #[serde(flatten)]
    pub typed: Typed,
    /// When it was made, in milliseconds since 1970.
    pub kept: u64,
}

#[derive(Debug, Default, Serialize)]
pub struct Held {
    copies: Vec<Copy>,
    /// How many there are that are damaged. They are left where they are.
    unread: usize,
    /// How many another program has at this moment. Asked again once it has done, they are given; the
    /// next copy of the same file, or its drop, would take them away before anybody saw them.
    busy: usize,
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

/// Where the copy of this file is, without the number that ends its name. It is the same one however the
/// paths are written: Windows takes capitals and small letters for the same, and both slashes.
pub fn called(folder: &Path, project: &str, file: &str) -> PathBuf {
    let plain = |path: &str| path.replace('/', "\\").trim_end_matches('\\').to_lowercase();
    // No path holds this character, so no two pairs give the same.
    let digest = Sha256::digest(format!("{}\0{}", plain(project), plain(file)));
    let name: Vec<String> = digest.iter().map(|byte| format!("{byte:02x}")).collect();
    folder.join(name.concat())
}

fn numbered(path: &Path, number: u64) -> PathBuf {
    path.with_extension(number.to_string())
}

/// The numbers there are of each copy, from the oldest to the newest. A copy is never written over: the
/// next one has the next number, and those before it go once it is whole. So one is whole however the app
/// or the computer ends, and whatever other programs do with these files meanwhile.
pub fn numbers(folder: &Path) -> Done<BTreeMap<PathBuf, Vec<u64>>> {
    let mut all: BTreeMap<PathBuf, Vec<u64>> = BTreeMap::new();
    let files = match fs::read_dir(folder) {
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(all),
        files => files?,
    };
    for file in files {
        let path = file?.path();
        let number = path.extension().and_then(|ending| ending.to_str()?.parse().ok());
        if let Some(number) = number {
            all.entry(path.with_extension("")).or_default().push(number);
        }
    }
    all.values_mut().for_each(|numbers| numbers.sort_unstable());
    Ok(all)
}

fn held(folder: &Path) -> Done<Held> {
    let mut held = Held::default();
    for (path, numbers) in numbers(folder)? {
        let (whole, busy) = newest(&path, numbers);
        held.unread += usize::from(whole.is_none() && busy == 0);
        held.busy += busy;
        held.copies.extend(whole);
    }
    Ok(held)
}

/// The newest of a copy that is whole, and how many newer ones another program has at this moment.
pub fn newest(path: &Path, numbers: Vec<u64>) -> (Option<Copy>, usize) {
    let (mut whole, mut busy) = (None, 0);
    for number in numbers.into_iter().rev() {
        match fs::read(numbered(path, number)) {
            // Where it is not whole, the app ended while it wrote it, and the one before is there.
            Ok(text) => whole = serde_json::from_slice(&text).ok(),
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            // Another program has it, or this app where it runs a second time. An older one may be
            // given, and that there is this one is said.
            Err(_) => busy += 1,
        }
        if whole.is_some() {
            break;
        }
    }
    (whole, busy)
}

pub fn keep(folder: &Path, copy: &Copy) -> Done<()> {
    fs::create_dir_all(folder)?;
    let path = called(folder, &copy.typed.project, &copy.typed.file);
    let older = numbers(folder)?.remove(&path).unwrap_or_default();
    let new = numbered(&path, older.last().map_or(0, |last| last + 1));
    if let Err(error) = write(&new, &serde_json::to_vec(copy)?) {
        // Where it was there already, it is that of the app which runs a second time.
        if error.kind() != ErrorKind::AlreadyExists {
            let _ = fs::remove_file(new);
        }
        return Err(error);
    }
    for number in older {
        // One that another program has goes with the next, or with the drop.
        let _ = fs::remove_file(numbered(&path, number));
    }
    Ok(())
}

/// Writes a file that is not there yet, and that no other program can write or remove meanwhile, this
/// app among them where it runs a second time.
pub fn write(path: &Path, text: &[u8]) -> Done<()> {
    let mut file = OpenOptions::new().write(true).create_new(true).share_mode(0).open(path)?;
    file.write_all(text)?;
    file.sync_all()
}

/// The oldest goes first: where one of them cannot go yet, what stays is the newest.
pub fn remove(path: &Path) -> Done<()> {
    numbers_of(path)?.into_iter().try_for_each(|number| remove_one(path, number))
}

/// Removes those from before the newest that is whole, which another program had when that one was made.
/// Each goes that can, and the error is of one that cannot yet.
pub fn remove_older(path: &Path) -> Done<()> {
    let mut older = numbers_of(path)?;
    while let Some(newest) = older.pop() {
        match fs::read(numbered(path, newest)) {
            Ok(text) if serde_json::from_slice::<Copy>(&text).is_ok() => break,
            // Nothing takes the place of the others where the app ended while it wrote this one.
            Ok(_) => {}
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            // There is none that could be older.
            Err(_) if older.is_empty() => break,
            Err(error) => return Err(error),
        }
    }
    let left: Vec<_> =
        older.into_iter().filter_map(|number| remove_one(path, number).err()).collect();
    left.into_iter().next().map_or(Ok(()), Err)
}

fn numbers_of(path: &Path) -> Done<Vec<u64>> {
    Ok(numbers(path.parent().unwrap_or(path))?.remove(path).unwrap_or_default())
}

/// That it is gone already is what was asked for.
fn remove_one(path: &Path, number: u64) -> Done<()> {
    match fs::remove_file(numbered(path, number)) {
        Err(error) if error.kind() != ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::fs::File;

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
        assert_eq!(told, json!({ "copies": [one], "unread": 0, "busy": 0 }));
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
        let damaged = folder.join("damaged.0");
        fs::write(&damaged, r#"{ "project": "C:\\one", "te"#).unwrap();
        assert_eq!(texts(&folder), ["whole"]);
        assert_eq!(held(&folder).unwrap().unread, 1);
        assert!(damaged.exists());
    }

    /// Half of a copy, as one that was being written when the app ended.
    const HALF: &str = r#"{ "project": "C:\\one", "te"#;
    // What another program that has a file open lets the others do with it.
    const READ_IT: u32 = 1;
    const REMOVE_IT: u32 = 4;

    fn open_elsewhere(path: &Path, others_may: u32) -> File {
        OpenOptions::new().read(true).share_mode(others_may).open(path).unwrap()
    }

    /// The numbers of the one copy of these tests.
    fn kept(folder: &Path) -> Vec<u64> {
        numbers(folder).unwrap().into_values().flatten().collect()
    }

    fn one(folder: &Path, text: &str) -> Done<()> {
        keep(folder, &copy("C:\\one", "main.md", text))
    }

    fn its_path(folder: &Path) -> PathBuf {
        called(folder, "C:\\one", "main.md")
    }

    #[test]
    fn one_that_was_being_written_when_the_app_ended_hides_not_the_one_before_it() {
        let (_own, folder) = own();
        one(&folder, "ten seconds before").unwrap();
        fs::write(numbered(&its_path(&folder), 1), HALF).unwrap();
        assert_eq!(texts(&folder), ["ten seconds before"]);
        assert_eq!(held(&folder).unwrap().unread, 0);
        // The next one is not written over either of them, and both go once it is whole.
        one(&folder, "later").unwrap();
        assert_eq!((texts(&folder), kept(&folder)), (vec!["later".into()], vec![2]));
    }

    #[test]
    fn it_is_kept_while_a_backup_has_the_one_before_and_that_one_never_comes_back() {
        let (_own, folder) = own();
        one(&folder, "old").unwrap();
        let backup = open_elsewhere(&numbered(&its_path(&folder), 0), READ_IT);
        one(&folder, "newer").unwrap();
        one(&folder, "newest").unwrap();
        assert_eq!((texts(&folder), kept(&folder)), (vec!["newest".into()], vec![0, 2]));
        drop(backup);
        assert_eq!(texts(&folder), ["newest"]);
        one(&folder, "after").unwrap();
        assert_eq!((texts(&folder), kept(&folder)), (vec!["after".into()], vec![3]));
    }

    #[test]
    fn no_try_that_ends_half_way_costs_the_newest_whole_one() {
        let (_own, folder) = own();
        one(&folder, "old").unwrap();
        // A backup has the old one, and a scanner the newest: neither can go, nor be moved.
        let backup = open_elsewhere(&numbered(&its_path(&folder), 0), READ_IT);
        one(&folder, "newest").unwrap();
        let scanner = open_elsewhere(&numbered(&its_path(&folder), 1), READ_IT);
        // The app ends while it writes the next one.
        fs::write(numbered(&its_path(&folder), 2), HALF).unwrap();
        assert_eq!(texts(&folder), ["newest"]);
        drop((backup, scanner));
        assert_eq!(texts(&folder), ["newest"]);
        assert_eq!(held(&folder).unwrap().unread, 0);
    }

    #[test]
    fn one_that_cannot_be_read_at_that_moment_is_not_taken_for_half_a_one() {
        let (_own, folder) = own();
        one(&folder, "old").unwrap();
        let backup = open_elsewhere(&numbered(&its_path(&folder), 0), READ_IT);
        one(&folder, "newest").unwrap();
        let scanner = open_elsewhere(&numbered(&its_path(&folder), 1), REMOVE_IT);
        assert_eq!(texts(&folder), ["old"]);
        // Nobody is to take the old one back without being told that there is another. It is not damaged:
        // it is there to be had once the other program has done.
        let Held { busy, unread, .. } = held(&folder).unwrap();
        assert_eq!((busy, unread), (1, 0));
        drop((backup, scanner));
        assert_eq!(texts(&folder), ["newest"]);
        assert_eq!(held(&folder).unwrap().busy, 0);
        // And so where it stands alone.
        one(&folder, "alone").unwrap();
        let scanner = open_elsewhere(&numbered(&its_path(&folder), 2), REMOVE_IT);
        let Held { copies, busy, unread } = held(&folder).unwrap();
        assert_eq!((copies.len(), busy, unread), (0, 1, 0));
        drop(scanner);
        assert_eq!(texts(&folder), ["alone"]);
    }

    #[test]
    fn the_newest_is_the_one_with_the_highest_number_and_not_the_last_of_the_alphabet() {
        let (_own, folder) = own();
        for (number, text) in [(9, "ninth"), (10, "tenth")] {
            fs::create_dir_all(&folder).unwrap();
            let whole = serde_json::to_vec(&copy("C:\\one", "main.md", text)).unwrap();
            fs::write(numbered(&its_path(&folder), number), whole).unwrap();
        }
        assert_eq!(texts(&folder), ["tenth"]);
        one(&folder, "next").unwrap();
        assert_eq!((texts(&folder), kept(&folder)), (vec!["next".into()], vec![11]));
    }

    #[test]
    fn a_drop_takes_the_oldest_first_and_then_all_of_them() {
        let (_own, folder) = own();
        one(&folder, "old").unwrap();
        let backup = open_elsewhere(&numbered(&its_path(&folder), 0), READ_IT);
        one(&folder, "newest").unwrap();
        // It cannot all go yet. What is left is the newest, not a text older than the one saved.
        assert!(remove(&its_path(&folder)).is_err());
        assert_eq!(texts(&folder), ["newest"]);
        drop(backup);
        fs::write(numbered(&its_path(&folder), 2), HALF).unwrap();
        remove(&its_path(&folder)).unwrap();
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 0);
    }

    #[test]
    fn what_could_not_go_when_the_next_was_kept_goes_by_itself_once_it_can() {
        let (_own, folder) = own();
        one(&folder, "thrown away").unwrap();
        let backup = open_elsewhere(&numbered(&its_path(&folder), 0), READ_IT);
        one(&folder, "another").unwrap();
        // One of them cannot go yet, and that is said. The other does not wait for it.
        fs::write(numbered(&its_path(&folder), 2), HALF).unwrap();
        one(&folder, "newest").unwrap();
        fs::write(numbered(&its_path(&folder), 1), HALF).unwrap();
        assert!(remove_older(&its_path(&folder)).is_err());
        assert_eq!((texts(&folder), kept(&folder)), (vec!["newest".into()], vec![0, 3]));
        drop(backup);
        remove_older(&its_path(&folder)).unwrap();
        assert_eq!((texts(&folder), kept(&folder)), (vec!["newest".into()], vec![3]));
        // There is none before it any more, or none at all, and that is what was asked for.
        remove_older(&its_path(&folder)).unwrap();
        assert_eq!(texts(&folder), ["newest"]);
        remove_older(&called(&folder, "C:\\two", "main.md")).unwrap();
    }

    #[test]
    fn the_newest_whole_one_never_goes_as_one_that_is_older() {
        let (_own, folder) = own();
        one(&folder, "whole").unwrap();
        // The app ended while it wrote the next.
        fs::write(numbered(&its_path(&folder), 1), HALF).unwrap();
        remove_older(&its_path(&folder)).unwrap();
        assert_eq!(texts(&folder), ["whole"]);
        // Whether the next is whole cannot be told while a scanner has it.
        let scanner = open_elsewhere(&numbered(&its_path(&folder), 1), REMOVE_IT);
        assert!(remove_older(&its_path(&folder)).is_err());
        drop(scanner);
        assert_eq!(texts(&folder), ["whole"]);
        // Where none is whole there is nothing that takes their place.
        fs::write(numbered(&its_path(&folder), 0), HALF).unwrap();
        remove_older(&its_path(&folder)).unwrap();
        assert_eq!(kept(&folder), [0, 1]);
    }

    #[test]
    fn where_there_is_one_alone_none_is_said_to_be_older() {
        let (_own, folder) = own();
        one(&folder, "alone").unwrap();
        let scanner = open_elsewhere(&numbered(&its_path(&folder), 0), REMOVE_IT);
        remove_older(&its_path(&folder)).unwrap();
        drop(scanner);
        assert_eq!(texts(&folder), ["alone"]);
    }

    #[test]
    fn where_it_cannot_be_written_that_is_said_and_the_one_before_is_whole() {
        let (own, folder) = own();
        one(&folder, "before").unwrap();
        // The app runs a second time, and writes the one with the same number.
        let other = numbered(&its_path(&folder), 1);
        fs::write(&other, HALF).unwrap();
        let why = write(&other, b"after").map_err(not_kept);
        let told: Value = serde_json::to_value(why.err().unwrap()).unwrap();
        assert_eq!(told["code"], "not-kept");
        assert_eq!(
            fs::read_to_string(&other).unwrap(),
            HALF,
            "it wrote over what another app writes"
        );
        assert_eq!(texts(&folder), ["before"]);
        // And where the folder itself cannot be made.
        let no_folder = own.path().join("a file");
        fs::write(&no_folder, "").unwrap();
        assert!(one(&no_folder, "after").is_err());
    }

    /// What was typed last is what is given, whatever other programs hold and wherever the app ends.
    /// It is given, or that there is one is said: never an older one without a word.
    #[test]
    fn no_run_of_tries_gives_an_older_text_and_says_nothing() {
        let mut state = 20_261_227_u64;
        let mut next = move |below: u64| {
            state = state * 48_271 % 2_147_483_647;
            state % below
        };
        for _ in 0..25 {
            let (_own, folder) = own();
            let mut newest = None;
            let mut elsewhere: Vec<File> = Vec::new();
            for time in 0..12 {
                let numbers = kept(&folder);
                let some = usize::try_from(next(8)).unwrap();
                match (next(6), numbers.get(some)) {
                    (0, Some(number)) => {
                        let path = numbered(&its_path(&folder), *number);
                        let may = [READ_IT, REMOVE_IT, READ_IT | REMOVE_IT][some % 3];
                        elsewhere
                            .extend(OpenOptions::new().read(true).share_mode(may).open(path).ok());
                    }
                    (1, Some(_)) => elsewhere.clear(),
                    // What another program has stays, and that is all this can say.
                    (3, Some(_)) => {
                        let _ = remove_older(&its_path(&folder));
                    }
                    // The app ends while it writes the next one.
                    (2, Some(_)) => {
                        let number = numbers.last().unwrap() + 1;
                        fs::write(numbered(&its_path(&folder), number), HALF).unwrap();
                    }
                    _ => {
                        one(&folder, &format!("{time}")).unwrap();
                        newest = Some(format!("{time}"));
                    }
                }
                let held = held(&folder).unwrap();
                let given = held.copies.first().map(|copy| copy.typed.text.clone());
                assert!(given == newest || held.busy > 0, "{given:?} for {newest:?}");
            }
            elsewhere.clear();
            let held = held(&folder).unwrap();
            assert_eq!(held.copies.first().map(|copy| copy.typed.text.clone()), newest);
        }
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
