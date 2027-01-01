//! What the app remembers from one start to the next, in one file of its own folder. Of a paper it
//! holds the path of its folder, and nothing else.

use std::fs;
use std::io::{ErrorKind, Result as Done};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use engine_host::Fault;
use serde::Deserialize;
use serde_json::{Map, Value};
use tauri::{AppHandle, Manager, State};

const FILE: &str = "settings.json";
/// Names another folder for it, in a build made for the tests: they leave the person's alone.
const ELSEWHERE: &str = "MANUSCRIPT_GUARD_SETTINGS";

/// Lets one part of the app at a time read or write the file.
#[derive(Default)]
pub struct Settings(Mutex<()>);

impl Settings {
    fn turn(&self) -> MutexGuard<'_, ()> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn recent(&self, app: &AppHandle, list: &str) -> Result<Vec<String>, Fault> {
        let _turn = self.turn();
        Ok(read(&folder(app)?).map_err(not_kept)?.folders(list))
    }

    fn keep(&self, app: &AppHandle, list: &str, folders: Vec<String>) -> Result<(), Fault> {
        let _turn = self.turn();
        keep(&folder(app)?, list, folders).map_err(not_kept)
    }
}

/// The folders of the projects opened last, the latest first, under this name.
const PROJECTS: &str = "projects";
/// Those of the papers somebody else wrote. They have a list of their own, so that one is not lost from
/// sight, and never deleted, for the projects that were opened since.
const THEIRS: &str = "theirs";

/// What the file holds. What a later version of the app keeps in it is left as it is.
#[derive(Default)]
struct Kept(Map<String, Value>);

impl Kept {
    fn folders(&self, list: &str) -> Vec<String> {
        let kept = self.0.get(list).map(Vec::<String>::deserialize);
        kept.and_then(Result::ok).unwrap_or_default()
    }
}

#[tauri::command(async)]
pub fn projects_recent(
    app: AppHandle,
    settings: State<'_, Settings>,
) -> Result<Vec<String>, Fault> {
    settings.recent(&app, PROJECTS)
}

#[tauri::command(async)]
pub fn projects_keep(
    app: AppHandle,
    settings: State<'_, Settings>,
    projects: Vec<String>,
) -> Result<(), Fault> {
    settings.keep(&app, PROJECTS, projects)
}

#[tauri::command(async)]
pub fn theirs_recent(app: AppHandle, settings: State<'_, Settings>) -> Result<Vec<String>, Fault> {
    settings.recent(&app, THEIRS)
}

#[tauri::command(async)]
pub fn theirs_keep(
    app: AppHandle,
    settings: State<'_, Settings>,
    folders: Vec<String>,
) -> Result<(), Fault> {
    settings.keep(&app, THEIRS, folders)
}

/// The app's own folder on this computer.
pub fn folder(app: &AppHandle) -> Result<PathBuf, Fault> {
    if cfg!(debug_assertions)
        && let Some(folder) = std::env::var_os(ELSEWHERE)
    {
        return Ok(folder.into());
    }
    // The paths are those of this computer, so the file does not follow the person to another.
    app.path().app_local_data_dir().map_err(not_kept)
}

fn not_kept(why: impl ToString) -> Fault {
    Fault::new("not-kept", Some(why.to_string()))
}

/// What is kept. A file that says nothing the app can read is begun anew.
fn read(folder: &Path) -> Done<Kept> {
    match fs::read(folder.join(FILE)) {
        Ok(text) => Ok(Kept(serde_json::from_slice(&text).unwrap_or_default())),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(Kept::default()),
        Err(error) => Err(error),
    }
}

/// Writes beside the file and puts that in its place, so that it is whole however the app ends.
fn keep(folder: &Path, list: &str, folders: Vec<String>) -> Done<()> {
    let Kept(mut kept) = read(folder)?;
    kept.insert(list.into(), folders.into());
    fs::create_dir_all(folder)?;
    let new = folder.join(FILE).with_extension("new");
    fs::write(&new, serde_json::to_vec_pretty(&kept)?)?;
    fs::rename(new, folder.join(FILE))
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use serde_json::json;

    use super::*;

    /// A folder of the test's own, not made yet, and removed with it.
    struct Own(PathBuf);

    impl Own {
        fn new(name: &str) -> Self {
            let folder =
                std::env::temp_dir().join(format!("mg-settings-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&folder);
            Self(folder)
        }

        fn written(&self) -> Value {
            serde_json::from_slice(&fs::read(self.0.join(FILE)).unwrap()).unwrap()
        }
    }

    impl Drop for Own {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn what_is_kept_is_there_at_the_next_start_and_is_the_folders_alone() {
        let own = Own::new("kept");
        assert!(read(&own.0).unwrap().folders(PROJECTS).is_empty());
        keep(&own.0, PROJECTS, vec!["C:\\papers\\論文".into(), "D:\\two".into()]).unwrap();
        assert_eq!(read(&own.0).unwrap().folders(PROJECTS), ["C:\\papers\\論文", "D:\\two"]);
        assert_eq!(own.written(), json!({ "projects": ["C:\\papers\\論文", "D:\\two"] }));
        keep(&own.0, PROJECTS, vec![]).unwrap();
        assert!(read(&own.0).unwrap().folders(PROJECTS).is_empty());
        // Nothing is left beside it.
        assert_eq!(fs::read_dir(&own.0).unwrap().count(), 1);
    }

    #[test]
    fn what_a_later_version_keeps_is_left_as_it_is() {
        let own = Own::new("later");
        fs::create_dir_all(&own.0).unwrap();
        fs::write(own.0.join(FILE), r#"{ "window": { "wide": 900 } }"#).unwrap();
        keep(&own.0, PROJECTS, vec!["C:\\one".into()]).unwrap();
        assert_eq!(own.written(), json!({ "projects": ["C:\\one"], "window": { "wide": 900 } }));
    }

    #[test]
    fn the_papers_somebody_else_wrote_have_a_list_of_their_own() {
        let own = Own::new("theirs");
        keep(&own.0, PROJECTS, vec!["C:\\mine".into()]).unwrap();
        keep(&own.0, THEIRS, vec!["C:\\review".into()]).unwrap();
        assert_eq!(own.written(), json!({ "projects": ["C:\\mine"], "theirs": ["C:\\review"] }));
        keep(&own.0, THEIRS, vec![]).unwrap();
        assert!(read(&own.0).unwrap().folders(THEIRS).is_empty());
        assert_eq!(read(&own.0).unwrap().folders(PROJECTS), ["C:\\mine"]);
    }

    #[test]
    fn a_list_a_later_version_writes_in_another_way_costs_nothing_else() {
        let own = Own::new("other-list");
        fs::create_dir_all(&own.0).unwrap();
        let later = r#"{ "projects": [{ "path": "C:\\one" }], "window": { "wide": 900 } }"#;
        fs::write(own.0.join(FILE), later).unwrap();
        assert!(read(&own.0).unwrap().folders(PROJECTS).is_empty());
        keep(&own.0, PROJECTS, vec!["C:\\two".into()]).unwrap();
        assert_eq!(own.written(), json!({ "projects": ["C:\\two"], "window": { "wide": 900 } }));
    }

    #[test]
    fn a_file_that_cannot_be_understood_is_begun_anew() {
        let own = Own::new("damaged");
        fs::create_dir_all(&own.0).unwrap();
        for damaged in ["", "{ \"projects\": [", "{ \"projects\": 5 }", "[]"] {
            fs::write(own.0.join(FILE), damaged).unwrap();
            assert!(read(&own.0).unwrap().folders(PROJECTS).is_empty(), "{damaged}");
        }
        keep(&own.0, PROJECTS, vec!["C:\\one".into()]).unwrap();
        assert_eq!(read(&own.0).unwrap().folders(PROJECTS), ["C:\\one"]);
    }

    #[test]
    fn what_cannot_be_kept_is_said() {
        let own = Own::new("refused");
        // A folder is where the file would be.
        fs::create_dir_all(own.0.join(FILE)).unwrap();
        assert!(read(&own.0).is_err());
        let fault = keep(&own.0, PROJECTS, vec![]).map_err(not_kept).err().unwrap();
        assert_eq!(serde_json::to_value(fault).unwrap()["code"], "not-kept");
        let words: Value = serde_json::from_str(include_str!("../../locales/en/app.json")).unwrap();
        assert!(words["recent"]["faults"]["not-kept"].is_string());
    }
}
