//! The letter of a journal that a person divides into the points of its reviewers, kept in the app's own
//! folder until its points are in the project, so that closing the app costs none of that work. There is
//! one for each project. Reviewers write in confidence: it goes when the window says so, and the window
//! says to the person that it is there.
//!
//! It is kept as the text that is not saved is (`unsaved`), in a folder of its own.

use std::io::{Error, ErrorKind, Result as Done};
use std::path::{Path, PathBuf};

use engine_host::Fault;
use tauri::{AppHandle, State};

use crate::settings;
use crate::unsaved::{Copy, Typed, Unsaved, called, keep, newest, not_kept, now, numbers, remove};

const FOLDER: &str = "letters";
/// What stands where a copy of the paper's text has the name of its file.
const LETTER: &str = "letter";

/// The letter of this project as the window gave it last, if there is one.
#[tauri::command(async)]
pub fn letter_held(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<Option<String>, Fault> {
    let _turn = unsaved.turn();
    held(&folder(&app)?, &project).map_err(|why| Fault::new("not-read", Some(why.to_string())))
}

#[tauri::command(async)]
pub fn letter_keep(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
    letter: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    keep(&folder(&app)?, &copy(project, letter)).map_err(not_kept)
}

/// Its points are in the project, or the person wants none of it.
#[tauri::command(async)]
pub fn letter_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove(&called(&folder(&app)?, &project, LETTER)).map_err(not_kept)
}

fn folder(app: &AppHandle) -> Result<PathBuf, Fault> {
    Ok(settings::folder(app)?.join(FOLDER))
}

fn copy(project: String, text: String) -> Copy {
    let typed = Typed { project, file: LETTER.into(), digest: String::new(), text };
    Copy { typed, kept: now() }
}

/// An older one is never given for one that cannot be read at this moment.
fn held(folder: &Path, project: &str) -> Done<Option<String>> {
    let path = called(folder, project, LETTER);
    let Some(numbers) = numbers(folder)?.remove(&path) else { return Ok(None) };
    match newest(&path, numbers) {
        (Some(copy), 0) => Ok(Some(copy.typed.text)),
        (None, 0) => Err(Error::new(ErrorKind::InvalidData, "it is damaged")),
        _ => Err(Error::new(ErrorKind::ResourceBusy, "another program has it open")),
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use std::fs::{self, OpenOptions};
    use std::os::windows::fs::OpenOptionsExt;

    use tempfile::tempdir;

    use super::*;

    const ONE: &str = "C:\\papers\\論文";

    fn kept(folder: &Path, project: &str, letter: &str) {
        keep(folder, &copy(project.into(), letter.into())).unwrap();
    }

    #[test]
    fn each_project_has_its_own_letter_until_it_is_dropped() {
        let own = tempdir().unwrap();
        let folder = own.path().join(FOLDER);
        assert_eq!(held(&folder, ONE).unwrap(), None);
        kept(&folder, ONE, "first");
        kept(&folder, "C:\\papers\\two", "of another");
        kept(&folder, "c:/Papers/論文/", "1. Define a case.\n年齢");
        assert_eq!(held(&folder, ONE).unwrap().unwrap(), "1. Define a case.\n年齢");
        remove(&called(&folder, ONE, LETTER)).unwrap();
        assert_eq!(held(&folder, ONE).unwrap(), None);
        assert_eq!(held(&folder, "C:\\papers\\two").unwrap().unwrap(), "of another");
        // Nothing of the one that was dropped is left.
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
    }

    #[test]
    fn one_that_cannot_be_read_is_said_and_is_not_taken_for_none() {
        let own = tempdir().unwrap();
        let folder = own.path().join(FOLDER);
        kept(&folder, ONE, "older");
        let [first, second] =
            [0, 1].map(|n| called(&folder, ONE, LETTER).with_extension(n.to_string()));
        fs::copy(&first, &second).unwrap();
        let elsewhere = OpenOptions::new().read(true).share_mode(4).open(&second).unwrap();
        assert_eq!(held(&folder, ONE).unwrap_err().kind(), ErrorKind::ResourceBusy);
        drop(elsewhere);
        assert_eq!(held(&folder, ONE).unwrap().unwrap(), "older");
        for path in [&first, &second] {
            fs::write(path, "{ \"project\": ").unwrap();
        }
        assert_eq!(held(&folder, ONE).unwrap_err().kind(), ErrorKind::InvalidData);
    }
}
