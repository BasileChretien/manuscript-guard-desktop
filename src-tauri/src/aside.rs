//! The versions of a text that the person did not take, where a file had changed while they typed. Each
//! is kept for 30 days in the app's own folder, so that a choice made in haste loses nobody's words.
//!
//! The window says when one is kept and when it goes. As for the safety copy, it never names a place.

use std::cmp::Reverse;
use std::fs::{self, DirEntry};
use std::io::{ErrorKind, Result as Done};
use std::path::{Path, PathBuf};

use engine_host::Fault;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::settings;
use crate::unsaved::{Typed, Unsaved, called, not_kept, now, write};

const FOLDER: &str = "aside";
const ENDING: &str = "json";
/// How long one is kept, in milliseconds.
const KEPT: u64 = 30 * 24 * 60 * 60 * 1000;

/// Whose words they are.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Whose {
    /// What the person had typed.
    Mine,
    /// What was in the file.
    File,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Version {
    #[serde(flatten)]
    typed: Typed,
    whose: Whose,
    /// When it was put here, in milliseconds since 1970. No two of a file have the same.
    kept: u64,
}

#[derive(Debug, Default, Serialize)]
pub struct Held {
    /// The latest first.
    versions: Vec<Version>,
    /// How many there are that cannot be read. They are left where they are until their time is over.
    unread: usize,
}

/// Every version there is, of every paper, without those whose time is over.
#[tauri::command(async)]
pub fn aside_held(app: AppHandle, unsaved: State<'_, Unsaved>) -> Result<Held, Fault> {
    let _turn = unsaved.turn();
    held(&folder(&app)?, now()).map_err(not_kept)
}

/// Keeps this version beside all that are kept already.
#[tauri::command(async)]
pub fn aside_keep(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    typed: Typed,
    whose: Whose,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    keep(&folder(&app)?, Version { typed, whose, kept: now() }).map_err(not_kept)
}

/// The person wants this one no more.
#[tauri::command(async)]
pub fn aside_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
    file: String,
    kept: u64,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove(&named(&folder(&app)?, &project, &file, kept)).map_err(not_kept)
}

fn folder(app: &AppHandle) -> Result<PathBuf, Fault> {
    Ok(settings::folder(app)?.join(FOLDER))
}

/// Where a version is. Its name begins with the time, so that one whose time is over can go unread.
fn named(folder: &Path, project: &str, file: &str, kept: u64) -> PathBuf {
    let its = called(folder, project, file);
    let digest = its.file_name().unwrap_or_default().to_string_lossy().into_owned();
    folder.join(format!("{kept}-{digest}")).with_extension(ENDING)
}

fn kept_at(file: &DirEntry) -> Option<u64> {
    file.file_name().to_str()?.split_once('-')?.0.parse().ok()
}

fn held(folder: &Path, now: u64) -> Done<Held> {
    let mut held = Held::default();
    let files = match fs::read_dir(folder) {
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(held),
        files => files?,
    };
    for file in files {
        let file = file?;
        let path = file.path();
        let is_over = kept_at(&file).is_some_and(|kept| kept.saturating_add(KEPT) < now);
        if is_over {
            // One that another program has goes the next time.
            let _ = fs::remove_file(&path);
        } else if path.extension().is_some_and(|its| its == ENDING) {
            match fs::read(&path).ok().and_then(|its| serde_json::from_slice(&its).ok()) {
                Some(version) => held.versions.push(version),
                None => held.unread += 1,
            }
        }
    }
    held.versions.sort_by_key(|one| Reverse(one.kept));
    Ok(held)
}

/// Writes it under its own name at once, as the safety copy is: to give it that name later would depend
/// on every program that opens new files. One that a crash cut short stays, and is counted.
fn keep(folder: &Path, mut version: Version) -> Done<()> {
    fs::create_dir_all(folder)?;
    loop {
        let Version { typed: Typed { project, file, .. }, kept, .. } = &version;
        let path = named(folder, project, file, *kept);
        match write(&path, &serde_json::to_vec(&version)?) {
            // The two versions of one choice are kept in the same moment.
            Err(error) if error.kind() == ErrorKind::AlreadyExists => version.kept += 1,
            Err(error) => {
                let _ = fs::remove_file(path);
                return Err(error);
            }
            Ok(()) => return Ok(()),
        }
    }
}

fn remove(path: &Path) -> Done<()> {
    match fs::remove_file(path) {
        Err(error) if error.kind() != ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::fs::OpenOptions;
    use std::os::windows::fs::OpenOptionsExt;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::thread;

    use serde_json::json;
    use tempfile::{TempDir, tempdir};

    use super::*;

    const DAY: u64 = 24 * 60 * 60 * 1000;
    const THEN: u64 = 1_798_329_600_000;

    fn own() -> (TempDir, PathBuf) {
        let own = tempdir().unwrap();
        let folder = own.path().join(FOLDER);
        (own, folder)
    }

    fn version(file: &str, text: &str, kept: u64) -> Version {
        let typed = json!({ "project": "C:\\論文", "file": file, "digest": "d1", "text": text });
        Version { typed: serde_json::from_value(typed).unwrap(), whose: Whose::Mine, kept }
    }

    fn texts(folder: &Path, now: u64) -> Vec<String> {
        let told = serde_json::to_value(held(folder, now).unwrap()).unwrap();
        let all = told["versions"].as_array().unwrap();
        all.iter().map(|one| one["text"].as_str().unwrap().to_owned()).collect()
    }

    #[test]
    fn a_version_is_there_with_whose_it_is_and_when_it_was_kept() {
        let (_own, folder) = own();
        assert!(held(&folder, THEN).unwrap().versions.is_empty());
        let text = "# 結果\r\n\nOf 120 patients.\u{2028} 😀";
        keep(&folder, Version { whose: Whose::File, ..version("main.md", text, THEN) }).unwrap();
        let told = serde_json::to_value(held(&folder, THEN).unwrap()).unwrap();
        let one = json!({
            "project": "C:\\論文",
            "file": "main.md",
            "digest": "d1",
            "text": text,
            "whose": "file",
            "kept": THEN,
        });
        assert_eq!(told, json!({ "versions": [one], "unread": 0 }));
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
    }

    #[test]
    fn none_takes_the_place_of_another_and_the_latest_is_the_first() {
        let (_own, folder) = own();
        keep(&folder, version("main.md", "first", THEN)).unwrap();
        keep(&folder, version("main.md", "third", THEN + DAY)).unwrap();
        // The two versions of one choice are kept in the same moment.
        keep(&folder, version("main.md", "second", THEN)).unwrap();
        assert_eq!(texts(&folder, THEN + DAY), ["third", "second", "first"]);
    }

    #[test]
    fn it_goes_after_thirty_days_and_not_before() {
        let (_own, folder) = own();
        keep(&folder, version("main.md", "old", THEN)).unwrap();
        keep(&folder, version("main.md", "later", THEN + DAY)).unwrap();
        assert_eq!(texts(&folder, THEN + 30 * DAY), ["later", "old"]);
        assert_eq!(texts(&folder, THEN + 30 * DAY + 1), ["later"]);
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
        // A clock that was put back makes none of them old.
        assert_eq!(texts(&folder, 0), ["later"]);
    }

    #[test]
    fn one_that_is_dropped_goes_and_the_others_stay() {
        let (_own, folder) = own();
        keep(&folder, version("main.md", "unwanted", THEN)).unwrap();
        keep(&folder, version("supplement.md", "wanted", THEN)).unwrap();
        // However the paths are written.
        let path = named(&folder, "c:/論文/", "Main.md", THEN);
        remove(&path).unwrap();
        assert_eq!(texts(&folder, THEN), ["wanted"]);
        // There is none any more, and that is what was asked for.
        remove(&path).unwrap();
    }

    #[test]
    fn one_that_a_crash_cut_short_stays_until_its_time_is_over_and_is_counted() {
        let (_own, folder) = own();
        keep(&folder, version("main.md", "whole", THEN)).unwrap();
        let damaged = named(&folder, "C:\\論文", "damaged.md", THEN);
        fs::write(&damaged, r#"{ "project": "C:\\論文", "te"#).unwrap();
        let found = held(&folder, THEN).unwrap();
        assert_eq!((found.versions.len(), found.unread), (1, 1));
        assert!(damaged.exists());
        // Its time ends as that of the others does.
        assert_eq!(held(&folder, THEN + 31 * DAY).unwrap().unread, 0);
        assert!(!damaged.exists());
    }

    /// As an antivirus does, which reads each new file and lets nobody rename or remove it meanwhile.
    #[test]
    fn it_is_kept_and_given_though_another_program_opens_each_new_file() {
        const READ_IT: u32 = 1;
        let (_own, folder) = own();
        fs::create_dir_all(&folder).unwrap();
        let done = AtomicBool::new(false);
        thread::scope(|threads| {
            for _ in 0..3 {
                threads.spawn(|| {
                    while !done.load(Ordering::Relaxed) {
                        for file in fs::read_dir(&folder).unwrap().flatten() {
                            let _ =
                                OpenOptions::new().read(true).share_mode(READ_IT).open(file.path());
                        }
                    }
                });
            }
            let kept: Vec<bool> = (0..60)
                .map(|one| keep(&folder, version("main.md", &format!("{one}"), THEN)).is_ok())
                .collect();
            done.store(true, Ordering::Relaxed);
            assert_eq!(kept, [true; 60]);
        });
        let found = held(&folder, THEN).unwrap();
        assert_eq!((found.versions.len(), found.unread), (60, 0));
    }

    #[test]
    fn no_name_leads_out_of_the_folder() {
        let (own, folder) = own();
        for file in ["..\\..\\main.md", "C:\\Windows\\main.md", "main.md:hidden", "NUL", ""] {
            keep(&folder, version(file, file, THEN)).unwrap();
        }
        assert_eq!(texts(&folder, THEN).len(), 5);
        assert_eq!(fs::read_dir(own.path()).unwrap().count(), 1);
    }
}
