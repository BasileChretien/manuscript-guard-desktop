//! Watches the folder of the project that is open, and tells the window when something in it has
//! changed and then stayed still. What the change means is the engine's to say.

use std::path::{Path, PathBuf};
use std::sync::mpsc::{RecvTimeoutError, channel};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use engine_host::Fault;
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::State;
use tauri::ipc::Channel;

/// How long nothing has to change before the window is told. A program that saves a file can write
/// it in several goes.
const STILL: Duration = Duration::from_secs(2);

/// The folders at the top of a project that are not watched: the engine writes in the first at each
/// check, which would start another, and git in the second.
const LEFT_OUT: [&str; 2] = ["build", ".git"];

/// The folder that is watched, where one is.
#[derive(Default)]
pub struct Watched(Mutex<Option<RecommendedWatcher>>);

impl Watched {
    fn held(&self) -> MutexGuard<'_, Option<RecommendedWatcher>> {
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
    *held = Some(watch(&folder, STILL, move || {
        // It fails once the window is gone, and then there is nobody to tell.
        let _ = changed.send(());
    })?);
    Ok(())
}

#[tauri::command(async)]
pub fn project_leave(watched: State<'_, Watched>) {
    *watched.held() = None;
}

/// Watches until what it returns is dropped.
fn watch(
    folder: &Path,
    still: Duration,
    changed: impl Fn() + Send + 'static,
) -> Result<RecommendedWatcher, Fault> {
    let not_watched = |why: String| Fault::new("not-watched", Some(why));
    if !folder.is_absolute() {
        return Err(not_watched(folder.display().to_string()));
    }
    let (tell, told) = channel();
    let root = folder.to_path_buf();
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<Event>| {
        // What could not be read may have been a change.
        if event.map_or(true, |event| matters(&root, &event)) {
            let _ = tell.send(());
        }
    })
    .map_err(|error| not_watched(error.to_string()))?;
    watcher
        .watch(folder, RecursiveMode::Recursive)
        .map_err(|error| not_watched(error.to_string()))?;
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

/// Whether any of what changed is outside the folders left out.
fn matters(root: &Path, event: &Event) -> bool {
    let left_out = |path: &PathBuf| {
        let first = path.strip_prefix(root).ok().and_then(|inside| inside.components().next());
        first.is_some_and(|first| {
            LEFT_OUT.iter().any(|name| first.as_os_str().eq_ignore_ascii_case(name))
        })
    };
    event.need_rescan() || !event.paths.iter().all(left_out)
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::fs;
    use std::sync::mpsc::Receiver;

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

        fn watched(&self) -> (RecommendedWatcher, Receiver<()>) {
            let (tell, told) = channel();
            let watcher = watch(&self.0, SHORT, move || tell.send(()).unwrap_or_default()).unwrap();
            (watcher, told)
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
        let project = Project::new("left-out");
        let (_watcher, told) = project.watched();
        project.write("build/last-check.json");
        project.write(".git/index");
        assert!(told.recv_timeout(SHORT * 4).is_err());
        project.write("analysis/build/results.json");
        told.recv_timeout(LONG).unwrap();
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
            let fault = watch(Path::new(folder), SHORT, || {}).err().unwrap();
            assert_eq!(serde_json::to_value(fault).unwrap()["code"], "not-watched", "{folder}");
        }
    }

    #[test]
    fn the_code_has_its_words() {
        let words: Value = serde_json::from_str(include_str!("../../locales/en/app.json")).unwrap();
        assert!(words["project"]["faults"]["not-watched"].is_string());
    }
}
