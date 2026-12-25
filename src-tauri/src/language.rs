//! The window's commands for the engine's language server, which reads the paper's text as it is
//! typed. It is a second process of the same engine, beside the one that runs the commands, and
//! speaks the protocol that editors know.
//!
//! It is always ended at once, with the checks it started. It opens nothing for the person, and saves
//! none of the paper's text, so there is nothing to wait for or to leave open.

use engine_host::{Fault, Seat};
use tauri::ipc::Channel;
use tauri::webview::{PageLoadEvent, PageLoadPayload};
use tauri::{AppHandle, Manager, State, Webview};

use crate::engine::{Role, Told, begin};

/// The language server that runs, where one does.
#[derive(Default)]
pub struct Language(Seat);

impl Language {
    pub fn end(&self) {
        self.0.end();
    }
}

/// A page that is loaded again knows nothing of what the one before it started.
pub fn leave(webview: &Webview, page: &PageLoadPayload<'_>) {
    if page.event() == PageLoadEvent::Started {
        webview.state::<Language>().end();
    }
}

/// Starts the language server, once the one before it has ended.
#[tauri::command(async)]
pub fn language_start(
    app: AppHandle,
    language: State<'_, Language>,
    events: Channel<Told>,
) -> Result<(), Fault> {
    begin(&language.0, &app, Role::Language, events)
}

#[tauri::command(async)]
pub fn language_send(language: State<'_, Language>, message: String) -> Result<(), Fault> {
    language.0.send(message).map_err(|error| Fault::from(&error))
}

#[tauri::command(async)]
pub fn language_stop(language: State<'_, Language>) {
    language.end();
}
