//! The two commands the window has, and which engine they are for.

use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use engine_host::{Ended, Engine, Event, Launch};
use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};

/// How long the engine is given to stop its jobs and end, once the app closes.
const GRACE: Duration = Duration::from_secs(3);

/// The engine that runs, where one does.
#[derive(Default)]
pub struct Running(Mutex<Option<Engine>>);

impl Running {
    fn held(&self) -> MutexGuard<'_, Option<Engine>> {
        // The lock guards a handle, which is whole even where a thread that held it panicked.
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// What the window is told, in the shape of `EngineEvent` in src/engine/shell.ts.
#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Told {
    Message { text: String },
    Log { line: String },
    Ended { status: Option<i32>, broken: Option<String> },
}

impl From<Event> for Told {
    fn from(event: Event) -> Self {
        match event {
            Event::Message(text) => Self::Message { text },
            Event::Log(line) => Self::Log { line },
            Event::Ended(Ended::Exit(status)) => Self::Ended { status, broken: None },
            Event::Ended(Ended::Broken(why)) => Self::Ended { status: None, broken: Some(why) },
        }
    }
}

/// Starts the engine. The one before it is ended first, with everything it started, so that two
/// never work in the same folder.
#[tauri::command(async)]
pub fn engine_start(
    app: AppHandle,
    running: State<'_, Running>,
    events: Channel<Told>,
) -> Result<(), String> {
    let mut held = running.held();
    drop(held.take());
    let launch = launch(python(&app)?);
    let engine = Engine::start(&launch, move |event| {
        // It fails once the window is gone, and then there is nobody to tell.
        let _ = events.send(event.into());
    });
    *held = Some(engine.map_err(|error| error.to_string())?);
    Ok(())
}

#[tauri::command(async)]
pub fn engine_send(running: State<'_, Running>, message: String) -> Result<(), String> {
    match running.held().as_ref() {
        Some(engine) => engine.send(message).map_err(|error| error.to_string()),
        None => Err("the engine is not running".to_owned()),
    }
}

/// Ends the engine as the app closes.
pub fn finish(app: &AppHandle) {
    let engine = app.state::<Running>().held().take();
    if let Some(engine) = engine {
        engine.finish(GRACE);
    }
}

fn launch(python: PathBuf) -> Launch {
    Launch::new(python)
        // `-P`: a file in the folder the app was started from is not taken for one of the engine's.
        .args(&["-P", "-m", "manuscript_guard", "serve"])
        // What another Python on the computer needs would lead this one to the wrong files.
        .remove("PYTHONHOME")
        .remove("PYTHONPATH")
        // The app brings its engine, so a newer one is not offered.
        .set("MANUSCRIPT_GUARD_NO_UPDATES", "1")
}

/// The Python of the engine the app brings with it.
#[cfg(not(debug_assertions))]
fn python(app: &AppHandle) -> Result<PathBuf, String> {
    let resources = app.path().resource_dir().map_err(|error| error.to_string())?;
    Ok(resources.join("engine").join("python").join("python.exe"))
}

/// In a build made to work on the app, the one `npm run engine` installs.
#[cfg(debug_assertions)]
#[allow(clippy::unnecessary_wraps)]
fn python(_app: &AppHandle) -> Result<PathBuf, String> {
    let repository = PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/.."));
    Ok(repository.join("engine").join(".venv").join("Scripts").join("python.exe"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn told(event: Event) -> String {
        serde_json::to_string(&Told::from(event)).unwrap_or_default()
    }

    #[test]
    fn the_window_is_told_in_the_shape_it_reads() {
        assert_eq!(told(Event::Message("{}".into())), r#"{"kind":"message","text":"{}"}"#);
        assert_eq!(told(Event::Log("a line".into())), r#"{"kind":"log","line":"a line"}"#);
        assert_eq!(
            told(Event::Ended(Ended::Exit(Some(3)))),
            r#"{"kind":"ended","status":3,"broken":null}"#
        );
        assert_eq!(
            told(Event::Ended(Ended::Broken("no header".into()))),
            r#"{"kind":"ended","status":null,"broken":"no header"}"#
        );
    }
}
