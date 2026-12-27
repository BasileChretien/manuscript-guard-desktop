//! The window as the person closes it. The page is told first, so that what was typed last has its copy
//! before the window goes. It goes once the page says so, or after a while where the page does not, and
//! the person is asked nothing.

use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use tauri::ipc::Channel;
use tauri::{Manager, State, Window, WindowEvent};

/// How long the window waits. A copy takes a moment. A page that stands still would otherwise leave a
/// window that nobody can close.
const AT_MOST: Duration = Duration::from_secs(5);

pub struct Closing<Page = Channel<()>>(Mutex<Told<Page>>);

struct Told<Page> {
    /// The page, once it has asked to be told.
    page: Option<Page>,
    /// When it was told that the window closes.
    at: Option<Instant>,
}

impl<Page> Default for Closing<Page> {
    fn default() -> Self {
        Self(Mutex::new(Told { page: None, at: None }))
    }
}

impl<Page> Closing<Page> {
    /// Whether the window waits for the page, which is told once however often its cross is pressed.
    /// Where that takes longer than `at_most`, `go` is called.
    fn waits(
        &self,
        tell: impl FnOnce(&Page) -> bool,
        at_most: Duration,
        go: impl FnOnce() + Send + 'static,
    ) -> bool {
        let mut told = self.told();
        if let Some(at) = told.at {
            return at.elapsed() < at_most;
        }
        if !told.page.as_ref().is_some_and(tell) {
            return false;
        }
        told.at = Some(Instant::now());
        thread::spawn(move || {
            thread::sleep(at_most);
            go();
        });
        true
    }

    fn told(&self) -> MutexGuard<'_, Told<Page>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Tells the page when the window is about to close. A page that is loaded again asks anew.
#[tauri::command]
pub fn closing_tell(closing: State<'_, Closing>, asked: Channel<()>) {
    closing.told().page = Some(asked);
}

/// The page is done, so the window goes. It closes no window that the person did not close.
#[tauri::command(async)]
pub fn closing_done(closing: State<'_, Closing>, window: Window) {
    let is_closing = closing.told().at.is_some();
    if is_closing {
        leave(&window);
    }
}

pub fn hear(window: &Window, event: &WindowEvent) {
    let WindowEvent::CloseRequested { api, .. } = event else { return };
    let its = window.clone();
    let tell = |page: &Channel<()>| page.send(()).is_ok();
    if window.state::<Closing>().waits(tell, AT_MOST, move || leave(&its)) {
        api.prevent_close();
    }
}

fn leave(window: &Window) {
    // It fails where the window has gone already.
    let _ = window.destroy();
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;
    use std::sync::mpsc::channel;

    use super::*;

    const LONG: Duration = Duration::from_secs(20);

    fn with_a_page() -> Closing<()> {
        let closing = Closing::default();
        closing.told().page = Some(());
        closing
    }

    #[test]
    fn the_window_waits_for_the_page_and_tells_it_once() {
        let closing = with_a_page();
        let told = Cell::new(0);
        let tell = |(): &()| {
            told.set(told.get() + 1);
            true
        };
        assert!(closing.waits(tell, LONG, || {}));
        assert!(closing.waits(tell, LONG, || {}));
        assert_eq!(told.get(), 1);
    }

    #[test]
    fn a_page_that_does_not_answer_keeps_no_window_open() {
        let closing = with_a_page();
        let soon = Duration::from_millis(50);
        let (go, gone) = channel();
        assert!(closing.waits(|()| true, soon, move || go.send(()).unwrap_or_default()));
        assert_eq!(gone.recv_timeout(LONG), Ok(()));
        // Nor does one whose window could not be taken away then.
        assert!(!closing.waits(|()| true, soon, || {}));
    }

    #[test]
    fn a_window_whose_page_hears_nothing_closes_at_once() {
        assert!(!Closing::<()>::default().waits(|()| true, LONG, || {}));
        let closing = with_a_page();
        assert!(!closing.waits(|()| false, LONG, || {}));
        assert!(closing.told().at.is_none());
    }
}
