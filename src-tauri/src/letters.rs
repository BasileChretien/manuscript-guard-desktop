//! The letter of a journal that a person divides into the points of its reviewers, kept in the app's own
//! folder until its points are in the project, so that closing the app costs none of that work. There is
//! one for each project. Reviewers write in confidence: it goes when the window says so, and the window
//! says to the person that it is there. And what the person has typed for those points, or for those of the
//! review panel, or found as they read for that panel or looked at a figure, and not saved yet, which goes
//! once it is in the project.
//!
//! Each is kept as the text that is not saved is (`unsaved`), in a folder of its own.

use std::io::{Error, ErrorKind, Result as Done};
use std::path::{Path, PathBuf};

use engine_host::Fault;
use tauri::{AppHandle, State};

use crate::settings;
use crate::unsaved::{
    Copy, Typed, Unsaved, called, keep, newest, not_kept, now, numbers, remove, remove_older,
};

/// What is kept, one for each project.
struct What {
    folder: &'static str,
    /// What stands where a copy of the paper's text has the name of its file.
    file: &'static str,
}

const LETTER: What = What { folder: "letters", file: "letter" };
const ANSWERS: What = What { folder: "answers", file: "answers" };
const PANEL: What = What { folder: "panel-answers", file: "panel" };
const READINGS: What = What { folder: "panel-readings", file: "reading" };
const FIGURES: What = What { folder: "figure-readings", file: "figures" };

/// The letter of this project as the window gave it last, if there is one.
#[tauri::command(async)]
pub fn letter_held(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<Option<String>, Fault> {
    let _turn = unsaved.turn();
    held(&folder(&app, &LETTER)?, &LETTER, &project).map_err(not_read)
}

#[tauri::command(async)]
pub fn letter_keep(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
    letter: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    keep(&folder(&app, &LETTER)?, &copy(&LETTER, project, letter)).map_err(not_kept)
}

/// Its points are in the project, or the person wants none of it.
#[tauri::command(async)]
pub fn letter_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove(&called(&folder(&app, &LETTER)?, &project, LETTER.file)).map_err(not_kept)
}

/// What another program had when the letter there is now was kept: one that was thrown away before it, or
/// an older state of it. The window asks again until it is gone.
#[tauri::command(async)]
pub fn letter_older_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove_older(&called(&folder(&app, &LETTER)?, &project, LETTER.file)).map_err(not_kept)
}

/// What was typed for the points of this project's rounds as the window gave it last, if there is any.
#[tauri::command(async)]
pub fn answers_held(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<Option<String>, Fault> {
    let _turn = unsaved.turn();
    held(&folder(&app, &ANSWERS)?, &ANSWERS, &project).map_err(not_read)
}

#[tauri::command(async)]
pub fn answers_keep(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
    answers: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    keep(&folder(&app, &ANSWERS)?, &copy(&ANSWERS, project, answers)).map_err(not_kept)
}

/// What another program had when the answers there are now were kept, one of which may be over since. The
/// window asks again until it is gone.
#[tauri::command(async)]
pub fn answers_older_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove_older(&called(&folder(&app, &ANSWERS)?, &project, ANSWERS.file)).map_err(not_kept)
}

/// All of it is in the project, or the person wants none of it.
#[tauri::command(async)]
pub fn answers_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove(&called(&folder(&app, &ANSWERS)?, &project, ANSWERS.file)).map_err(not_kept)
}

/// What was typed for the points of this project's review panel as the window gave it last, if there is any.
#[tauri::command(async)]
pub fn panel_answers_held(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<Option<String>, Fault> {
    let _turn = unsaved.turn();
    held(&folder(&app, &PANEL)?, &PANEL, &project).map_err(not_read)
}

#[tauri::command(async)]
pub fn panel_answers_keep(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
    answers: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    keep(&folder(&app, &PANEL)?, &copy(&PANEL, project, answers)).map_err(not_kept)
}

/// What another program had when the answers there are now were kept, as `answers_older_drop` does.
#[tauri::command(async)]
pub fn panel_answers_older_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove_older(&called(&folder(&app, &PANEL)?, &project, PANEL.file)).map_err(not_kept)
}

/// All of it is in the project, or the person wants none of it.
#[tauri::command(async)]
pub fn panel_answers_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove(&called(&folder(&app, &PANEL)?, &project, PANEL.file)).map_err(not_kept)
}

/// What a person has read of this project's paper for the review panel, and not finished, as the window
/// gave it last, if there is any.
#[tauri::command(async)]
pub fn panel_readings_held(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<Option<String>, Fault> {
    let _turn = unsaved.turn();
    held(&folder(&app, &READINGS)?, &READINGS, &project).map_err(not_read)
}

#[tauri::command(async)]
pub fn panel_readings_keep(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
    readings: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    keep(&folder(&app, &READINGS)?, &copy(&READINGS, project, readings)).map_err(not_kept)
}

/// What another program had when the readings there are now were kept, as `answers_older_drop` does.
#[tauri::command(async)]
pub fn panel_readings_older_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove_older(&called(&folder(&app, &READINGS)?, &project, READINGS.file)).map_err(not_kept)
}

/// Each is filed in the project, or the person wants none of them.
#[tauri::command(async)]
pub fn panel_readings_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove(&called(&folder(&app, &READINGS)?, &project, READINGS.file)).map_err(not_kept)
}

/// What a person saw in the figures of this project's paper and has not finished, as the window gave it
/// last, if there is any.
#[tauri::command(async)]
pub fn figure_readings_held(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<Option<String>, Fault> {
    let _turn = unsaved.turn();
    held(&folder(&app, &FIGURES)?, &FIGURES, &project).map_err(not_read)
}

#[tauri::command(async)]
pub fn figure_readings_keep(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
    readings: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    keep(&folder(&app, &FIGURES)?, &copy(&FIGURES, project, readings)).map_err(not_kept)
}

/// What another program had when the readings there are now were kept, as `answers_older_drop` does.
#[tauri::command(async)]
pub fn figure_readings_older_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove_older(&called(&folder(&app, &FIGURES)?, &project, FIGURES.file)).map_err(not_kept)
}

/// All of it is in the project, or the person wants none of it.
#[tauri::command(async)]
pub fn figure_readings_drop(
    app: AppHandle,
    unsaved: State<'_, Unsaved>,
    project: String,
) -> Result<(), Fault> {
    let _turn = unsaved.turn();
    remove(&called(&folder(&app, &FIGURES)?, &project, FIGURES.file)).map_err(not_kept)
}

fn folder(app: &AppHandle, what: &What) -> Result<PathBuf, Fault> {
    Ok(settings::folder(app)?.join(what.folder))
}

#[allow(clippy::needless_pass_by_value)]
fn not_read(why: Error) -> Fault {
    Fault::new("not-read", Some(why.to_string()))
}

fn copy(what: &What, project: String, text: String) -> Copy {
    let typed = Typed { project, file: what.file.into(), digest: String::new(), text };
    Copy { typed, kept: now() }
}

/// An older one is never given for one that cannot be read at this moment.
fn held(folder: &Path, what: &What, project: &str) -> Done<Option<String>> {
    let path = called(folder, project, what.file);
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
        keep(folder, &copy(&LETTER, project.into(), letter.into())).unwrap();
    }

    #[test]
    fn each_project_has_its_own_letter_until_it_is_dropped() {
        let own = tempdir().unwrap();
        let folder = own.path().join(LETTER.folder);
        assert_eq!(held(&folder, &LETTER, ONE).unwrap(), None);
        kept(&folder, ONE, "first");
        kept(&folder, "C:\\papers\\two", "of another");
        kept(&folder, "c:/Papers/論文/", "1. Define a case.\n年齢");
        assert_eq!(held(&folder, &LETTER, ONE).unwrap().unwrap(), "1. Define a case.\n年齢");
        remove(&called(&folder, ONE, LETTER.file)).unwrap();
        assert_eq!(held(&folder, &LETTER, ONE).unwrap(), None);
        assert_eq!(held(&folder, &LETTER, "C:\\papers\\two").unwrap().unwrap(), "of another");
        // What is typed for the points is of other folders, and none is taken for another.
        assert_ne!(LETTER.folder, ANSWERS.folder);
        assert_ne!(LETTER.folder, PANEL.folder);
        assert_ne!(ANSWERS.folder, PANEL.folder);
        for other in [LETTER, ANSWERS, PANEL] {
            assert_ne!(READINGS.folder, other.folder);
        }
        assert_eq!(held(&folder, &ANSWERS, "C:\\papers\\two").unwrap(), None);
        assert_eq!(held(&folder, &PANEL, "C:\\papers\\two").unwrap(), None);
        assert_eq!(held(&folder, &READINGS, "C:\\papers\\two").unwrap(), None);
        // Nothing of the one that was dropped is left.
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
    }

    #[test]
    fn one_that_cannot_be_read_is_said_and_is_not_taken_for_none() {
        let own = tempdir().unwrap();
        let folder = own.path().join(LETTER.folder);
        kept(&folder, ONE, "older");
        let [first, second] =
            [0, 1].map(|n| called(&folder, ONE, LETTER.file).with_extension(n.to_string()));
        fs::copy(&first, &second).unwrap();
        let elsewhere = OpenOptions::new().read(true).share_mode(4).open(&second).unwrap();
        assert_eq!(held(&folder, &LETTER, ONE).unwrap_err().kind(), ErrorKind::ResourceBusy);
        drop(elsewhere);
        assert_eq!(held(&folder, &LETTER, ONE).unwrap().unwrap(), "older");
        for path in [&first, &second] {
            fs::write(path, "{ \"project\": ").unwrap();
        }
        assert_eq!(held(&folder, &LETTER, ONE).unwrap_err().kind(), ErrorKind::InvalidData);
    }
}
