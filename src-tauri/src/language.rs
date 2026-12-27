//! The window's commands for the engine's language server, which reads the paper's text as it is
//! typed. It is a second process of the same engine, beside the one that runs the commands, and
//! speaks the protocol that editors know.
//!
//! It is always ended at once, with the checks it started. It opens nothing for the person, and saves
//! none of the paper's text, so there is nothing to wait for or to leave open.
//!
//! The shell may take two calls of the window in either order, and one after the page that made it is
//! gone. So a page says which one it is as it starts a server, and which server a message is for.

use std::sync::{Mutex, MutexGuard, PoisonError};

use engine_host::{Fault, Seat};
use tauri::ipc::Channel;
use tauri::webview::{PageLoadEvent, PageLoadPayload};
use tauri::{AppHandle, Manager, State, Webview};

use crate::engine::{Role, Told, begin};

/// The language server that runs, where one does, and whose it is.
#[derive(Default)]
pub struct Language {
    seat: Seat,
    now: Mutex<Now>,
}

/// Each is counted from the start of the app.
#[derive(Default)]
struct Now {
    /// The page the window has.
    page: u32,
    /// The server that was started last.
    server: u32,
}

impl Language {
    /// The lock, also where a thread that held it panicked: two numbers are whole either way.
    fn now(&self) -> MutexGuard<'_, Now> {
        self.now.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Another page has the window. What the one before it started ends, and it starts no more.
    fn turn(&self) {
        // Kept until that has ended, so that none starts between the two.
        let mut now = self.now();
        now.page += 1;
        self.seat.end();
    }

    /// Starts a server for this page, where the window still has it, and gives the server's number.
    fn start(
        &self,
        page: u32,
        begin: impl FnOnce(&Seat) -> Result<(), Fault>,
    ) -> Result<u32, Fault> {
        let mut now = self.now();
        if now.page != page {
            return Err(gone());
        }
        // Also of one that does not start: nothing more is taken for the one before it, which ended.
        now.server += 1;
        begin(&self.seat)?;
        Ok(now.server)
    }

    /// Does this with the server of that number, where it is still the one that runs.
    fn with<T>(&self, server: u32, what: impl FnOnce(&Seat) -> T) -> Result<T, Fault> {
        let now = self.now();
        if now.server == server { Ok(what(&self.seat)) } else { Err(gone()) }
    }

    pub fn end(&self) {
        self.seat.end();
    }
}

fn gone() -> Fault {
    Fault::new("gone", None)
}

/// A page that is loaded again knows nothing of what the one before it started.
pub fn leave(webview: &Webview, page: &PageLoadPayload<'_>) {
    if page.event() == PageLoadEvent::Started {
        webview.state::<Language>().turn();
    }
}

/// Which page asks. It is answered on the window's own thread, on which pages are loaded too: in
/// another, it could come after the next page has the window, and be given that one's number.
#[tauri::command]
pub fn language_page(language: State<'_, Language>) -> u32 {
    language.now().page
}

/// Starts the language server, once the one before it has ended, and gives its number.
#[tauri::command(async)]
pub fn language_start(
    app: AppHandle,
    language: State<'_, Language>,
    page: u32,
    events: Channel<Told>,
) -> Result<u32, Fault> {
    language.start(page, |seat| begin(seat, &app, Role::Language, events))
}

#[tauri::command(async)]
pub fn language_send(
    language: State<'_, Language>,
    server: u32,
    message: String,
) -> Result<(), Fault> {
    let sent = language.with(server, |seat| seat.send(message))?;
    sent.map_err(|error| Fault::from(&error))
}

/// Stops this server. One that was started since is left alone.
#[tauri::command(async)]
pub fn language_stop(language: State<'_, Language>, server: u32) {
    // Where it is no longer the one that runs, it has ended.
    let _ = language.with(server, Seat::end);
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    fn nothing(_: &Seat) -> Result<(), Fault> {
        Ok(())
    }

    #[test]
    fn a_page_that_is_gone_starts_nothing() {
        let language = Language::default();
        language.turn();
        let page = language.now().page;
        assert_eq!(language.start(page, nothing).unwrap(), 1);
        language.turn();
        let mut begun = false;
        let late = language.start(page, |_| {
            begun = true;
            Ok(())
        });
        assert_eq!(late.unwrap_err().code, "gone");
        assert!(!begun);
        assert_eq!(language.start(page + 1, nothing).unwrap(), 2);
    }

    #[test]
    fn a_message_for_an_earlier_server_goes_to_no_other() {
        let language = Language::default();
        let first = language.start(0, nothing).unwrap();
        assert_eq!(language.with(first, |_| "sent").unwrap(), "sent");
        let second = language.start(0, nothing).unwrap();
        assert_eq!(language.with(first, |_| "sent").unwrap_err().code, "gone");
        assert!(language.with(second, |_| ()).is_ok());
    }

    #[test]
    fn one_that_does_not_start_takes_nothing_that_was_for_the_one_before() {
        let language = Language::default();
        let first = language.start(0, nothing).unwrap();
        let fault = language.start(0, |_| Err(Fault::new("not-started", None)));
        assert_eq!(fault.unwrap_err().code, "not-started");
        assert!(language.with(first, |_| ()).is_err());
    }
}
