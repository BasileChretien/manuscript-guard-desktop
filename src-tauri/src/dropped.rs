//! What the person drags over the window and drops on it. The window is told the paths, and whether
//! each is a folder: it can look at no file by itself. Nothing dropped is opened or read here.

use std::path::PathBuf;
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
    /// They went elsewhere.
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
#[derive(Default)]
pub struct Drops(Mutex<Option<Channel<Drag>>>);

impl Drops {
    fn told(&self) -> MutexGuard<'_, Option<Channel<Drag>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Tells the window of what is dropped on it from now on. A page that is loaded again asks anew.
#[tauri::command]
pub fn drops_tell(drops: State<'_, Drops>, drags: Channel<Drag>) {
    *drops.told() = Some(drags);
}

pub fn hear(window: &Window, event: &WindowEvent) {
    let WindowEvent::DragDrop(event) = event else { return };
    let Some(told) = window.state::<Drops>().told().clone() else { return };
    let event = event.clone();
    // Beside the window, which would stand still while a computer elsewhere is asked for a file.
    thread::spawn(move || {
        if let Some(drag) = read(&event) {
            // It fails once the page is gone, and then there is nobody to tell.
            let _ = told.send(drag);
        }
    });
}

/// What the window is told. It is not told of each move, nor of a path that is no text.
fn read(event: &DragDropEvent) -> Option<Drag> {
    match event {
        DragDropEvent::Enter { .. } => Some(Drag::Over),
        DragDropEvent::Leave => Some(Drag::Left),
        DragDropEvent::Drop { paths, .. } => {
            let named = paths.iter().filter(|path| path.to_str().is_some());
            let things = named.map(|path| Thing { path: path.clone(), folder: path.is_dir() });
            Some(Drag::Dropped { things: things.collect() })
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use tauri::PhysicalPosition;

    use super::*;

    #[test]
    fn the_window_is_told_what_was_dropped_and_which_of_it_is_a_folder() {
        let position = PhysicalPosition::new(1.0, 2.0);
        let folder = std::env::temp_dir();
        let file = folder.join("論文.docx");
        let paths = vec![folder.clone(), file.clone()];
        let told = |event| serde_json::to_value(read(&event)).unwrap_or_default();
        assert_eq!(
            told(DragDropEvent::Enter { paths: paths.clone(), position }),
            json!({ "kind": "over" })
        );
        assert_eq!(told(DragDropEvent::Over { position }), json!(null));
        assert_eq!(told(DragDropEvent::Leave), json!({ "kind": "left" }));
        assert_eq!(
            told(DragDropEvent::Drop { paths, position }),
            json!({ "kind": "dropped", "things": [
                { "path": folder, "folder": true },
                { "path": file, "folder": false },
            ] })
        );
    }
}
