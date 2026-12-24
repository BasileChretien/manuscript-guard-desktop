//! What the person drags over the window and drops on it. The window is told the paths, and whether
//! each is a folder: it can look at no file by itself. Nothing dropped is opened or read here.

use std::path::{Path, PathBuf};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{DragDropEvent, Manager, State, Window, WindowEvent};

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Drag {
    /// Files are held over the window.
    Over,
    /// They are no longer: they went elsewhere, or were dropped.
    Left,
    Dropped {
        things: Vec<Thing>,
    },
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Thing {
    path: PathBuf,
    folder: bool,
}

/// Where the window hears of it, once it has asked to.
pub struct Drops {
    told: Mutex<Option<Channel<Drag>>>,
    /// What was dropped, and whom to tell once it was looked at.
    looked_at: Sender<(Vec<PathBuf>, Channel<Drag>)>,
}

impl Drops {
    pub fn new() -> Self {
        let looked_at = in_order(Path::is_dir, |window: &Channel<Drag>, drag| {
            // It fails once the page is gone, and then there is nobody to tell.
            let _ = window.send(drag);
        });
        Self { told: Mutex::default(), looked_at }
    }

    fn told(&self) -> MutexGuard<'_, Option<Channel<Drag>>> {
        self.told.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Tells the window of what is dropped on it from now on. A page that is loaded again asks anew.
#[tauri::command]
pub fn drops_tell(drops: State<'_, Drops>, drags: Channel<Drag>) {
    *drops.told() = Some(drags);
}

pub fn hear(window: &Window, event: &WindowEvent) {
    let WindowEvent::DragDrop(event) = event else { return };
    let drops = window.state::<Drops>();
    let Some(told) = drops.told().clone() else { return };
    // The window is not told of each move.
    let now = match event {
        DragDropEvent::Enter { .. } => Drag::Over,
        DragDropEvent::Leave | DragDropEvent::Drop { .. } => Drag::Left,
        _ => return,
    };
    let _ = told.send(now);
    if let DragDropEvent::Drop { paths, .. } = event {
        let _ = drops.looked_at.send((paths.clone(), told));
    }
}

/// Looks at what is dropped, and tells of it in the order it was dropped in. A computer elsewhere can
/// take long to answer for a file, and the window would stand still meanwhile, so it is done beside.
/// What is dropped after it waits: told first, it would be written over by what was dropped before it.
fn in_order<Whom: Send + 'static>(
    is_folder: impl Fn(&Path) -> bool + Send + 'static,
    tell: impl Fn(&Whom, Drag) + Send + 'static,
) -> Sender<(Vec<PathBuf>, Whom)> {
    let (looked_at, dropped) = channel::<(Vec<PathBuf>, Whom)>();
    thread::spawn(move || {
        for (paths, whom) in dropped {
            // The window can be told of no path that is no text.
            let named = paths.into_iter().filter(|path| path.to_str().is_some());
            let things = named.map(|path| Thing { folder: is_folder(&path), path });
            tell(&whom, Drag::Dropped { things: things.collect() });
        }
    });
    looked_at
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use serde_json::json;

    use super::*;

    const LONG: Duration = Duration::from_secs(20);

    #[test]
    fn the_window_is_told_what_was_dropped_and_which_of_it_is_a_folder() {
        let folder = std::env::temp_dir();
        let file = folder.join("論文.docx");
        let (tell, told) = channel();
        let looked_at = in_order(Path::is_dir, move |(), drag| tell.send(drag).unwrap_or_default());
        assert!(looked_at.send((vec![folder.clone(), file.clone()], ())).is_ok());
        let said = told.recv_timeout(LONG).ok();
        assert_eq!(
            serde_json::to_value(said).unwrap_or_default(),
            json!({ "kind": "dropped", "things": [
                { "path": folder, "folder": true },
                { "path": file, "folder": false },
            ] })
        );
        for (drag, kind) in [(Drag::Over, "over"), (Drag::Left, "left")] {
            assert_eq!(serde_json::to_value(drag).unwrap_or_default(), json!({ "kind": kind }));
        }
    }

    #[test]
    fn what_was_dropped_first_is_told_first_however_long_it_takes_to_look_at() {
        let (tell, told) = channel();
        let slow = |path: &Path| {
            if path.starts_with("slow") {
                thread::sleep(Duration::from_millis(200));
            }
            false
        };
        let looked_at = in_order(slow, move |name, _| tell.send(*name).unwrap_or_default());
        for name in ["slow", "fast"] {
            assert!(looked_at.send((vec![name.into()], name)).is_ok());
        }
        assert_eq!([told.recv_timeout(LONG), told.recv_timeout(LONG)], [Ok("slow"), Ok("fast")]);
    }
}
