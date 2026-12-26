//! The window's commands for the engine, and which engine they are for. `language.rs` has those for
//! its language server.

use std::collections::BTreeMap;
use std::env;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::time::Duration;

use engine_host::{Ended, Event, Fault, Launch, Seat};
use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};

/// How long the engine is given to stop its jobs and end.
const GRACE: Duration = Duration::from_secs(3);

/// How the engine is started, which the tests of the web side read too. `-X utf8`: its log is in
/// UTF-8 from its first line. `-E`: no variable a person has set for Python changes that, and yet
/// the analyses the engine runs still have it. `-P`: a file in the folder the app was started from
/// is not taken for one of the engine's. The two variables removed would lead the engine's jobs,
/// which start without `-E`, to another Python's files. The app brings its engine, so no newer one
/// is offered.
const LAUNCH: &str = include_str!("../../engine/launch.json");

/// What the engine is started to do, each in a process of its own.
#[derive(Clone, Copy)]
pub enum Role {
    /// To run commands (`serve`).
    Commands,
    /// To read the text as it is typed (`lsp`).
    Language,
}

/// The engine that runs the commands, where one does.
#[derive(Default)]
pub struct Running(Seat);

impl Running {
    pub fn send(&self, message: String) -> Result<(), Fault> {
        self.0.send(message).map_err(|error| Fault::from(&error))
    }

    /// The ordinary end of the engine, where one runs.
    pub fn finish(&self) {
        self.0.finish(GRACE);
    }
}

/// What the window is told, in the shape of `EngineEvent` in src/engine/shell.ts.
#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Told {
    Message { text: String },
    Log { line: String },
    Ended { status: Option<i32>, broken: Option<Fault> },
}

impl From<Event> for Told {
    fn from(event: Event) -> Self {
        match event {
            Event::Message(text) => Self::Message { text },
            Event::Log(line) => Self::Log { line },
            Event::Ended(Ended::Exit(status)) => Self::Ended { status, broken: None },
            Event::Ended(Ended::Broken(fault)) => Self::Ended { status: None, broken: Some(fault) },
        }
    }
}

/// Starts the pinned engine in `seat`, in the place of the one there.
pub fn begin(seat: &Seat, app: &AppHandle, role: Role, events: Channel<Told>) -> Result<(), Fault> {
    let started = seat.start(&pinned(app, role)?, move |event| {
        // It fails once the window is gone, and then there is nobody to tell.
        let _ = events.send(event.into());
    });
    started.map_err(|error| Fault::from(&error))
}

/// Starts the engine, once the one before it has ended.
#[tauri::command(async)]
pub fn engine_start(
    app: AppHandle,
    running: State<'_, Running>,
    events: Channel<Told>,
) -> Result<(), Fault> {
    begin(&running.0, &app, Role::Commands, events)
}

#[tauri::command(async)]
pub fn engine_send(running: State<'_, Running>, message: String) -> Result<(), Fault> {
    running.send(message)
}

/// Stops an engine the window has no more use for.
#[tauri::command(async)]
pub fn engine_stop(running: State<'_, Running>) {
    running.finish();
}

#[derive(Deserialize)]
struct Described {
    args: Vec<String>,
    /// What follows them, for each role.
    serve: Vec<String>,
    language: Vec<String>,
    remove: Vec<String>,
    set: BTreeMap<String, String>,
}

fn launch(python: PathBuf, role: Role) -> Result<Launch, Fault> {
    let described: Described = serde_json::from_str(LAUNCH)
        .map_err(|error| Fault::new("not-started", Some(error.to_string())))?;
    let what = match role {
        Role::Commands => described.serve,
        Role::Language => described.language,
    };
    let launch = Launch::new(python).args(described.args).args(what);
    let launch = described.remove.iter().fold(launch, |launch, name| launch.remove(name));
    Ok(described.set.iter().fold(launch, |launch, (name, value)| launch.set(name, value)))
}

/// The engine the app is made for: the one it brings with it, or in a build made to work on the app,
/// the one `npm run engine` installs, with the programs this computer has.
fn pinned(app: &AppHandle, role: Role) -> Result<Launch, Fault> {
    let engine = bundled(app)?;
    let brought = launch(engine.join("python").join("python.exe"), role)?;
    let brought = with_programs(brought, &engine, env::var_os("PATH"));
    #[cfg(debug_assertions)]
    let brought = launch(installed_here(), role).unwrap_or(brought);
    Ok(brought)
}

fn bundled(app: &AppHandle) -> Result<PathBuf, Fault> {
    let resources = app.path().resource_dir();
    let resources =
        resources.map_err(|error| Fault::new("not-started", Some(error.to_string())))?;
    // Tauri gives it in the form `\\?\C:\...`, which not every program the engine starts can use.
    Ok(dunce::simplified(&resources).join("engine"))
}

/// The engine told where the programs beside it are. It looks for pandoc on PATH, where the app's is
/// put before any other. Poppler's it is told by name, since its folder also has libraries, which
/// on PATH another program could take for its own.
fn with_programs(launch: Launch, engine: &Path, path: Option<OsString>) -> Launch {
    let mut folders = engine.join("pandoc").into_os_string();
    if let Some(path) = path {
        folders.push(";");
        folders.push(path);
    }
    let poppler = engine.join("poppler").join("Library").join("bin").join("pdftotext.exe");
    launch.set("PATH", folders).set("MANUSCRIPT_GUARD_POPPLER", poppler)
}

/// Not in a release, which would carry the path of the computer it was built on.
#[cfg(debug_assertions)]
fn installed_here() -> PathBuf {
    let repository = PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/.."));
    repository.join("engine").join(".venv").join("Scripts").join("python.exe")
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::io;

    use engine_host::{EngineError, FrameError};

    use super::*;

    fn told(event: Event) -> String {
        serde_json::to_string(&Told::from(event)).unwrap()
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
            told(Event::Ended(Ended::Broken(Fault::new("no-length", None)))),
            r#"{"kind":"ended","status":null,"broken":{"code":"no-length","quoted":null}}"#
        );
    }

    #[test]
    fn the_catalogue_has_words_for_every_fault() {
        let words = include_str!("../../locales/en/app.json");
        let words: serde_json::Value = serde_json::from_str(words).unwrap();
        let odd = || io::Error::other("odd");
        let frames = [
            FrameError::Io(odd()),
            FrameError::NotAHeader("x".into()),
            FrameError::NoLength,
            FrameError::TooLong(9),
            FrameError::CutShort,
            FrameError::NotText(String::from_utf8(vec![0xff]).unwrap_err()),
        ];
        let engine = [
            EngineError::Start { program: "python.exe".into(), why: odd() },
            EngineError::Job(win32job::JobError::CreateFailed(odd())),
            EngineError::Pipes,
            EngineError::Gone,
        ];
        let faults = frames.iter().map(Fault::from).chain(engine.iter().map(Fault::from));
        for fault in faults {
            assert!(words["stopped"]["faults"][fault.code].is_string(), "{}", fault.code);
        }
    }

    #[test]
    fn the_engine_is_started_as_its_file_says() {
        let said = |role| format!("{:?}", launch("python.exe".into(), role).unwrap());
        for (role, what) in [
            (Role::Commands, r#""manuscript_guard", "serve"]"#),
            (Role::Language, r#""manuscript_guard", "lsp", "--stdio"]"#),
        ] {
            let launch = said(role);
            for part in ["utf8", "-P", what, "PYTHONPATH", "NO_UPDATES"] {
                assert!(launch.contains(part), "{part}: {launch}");
            }
        }
    }

    #[test]
    fn the_programs_the_app_brings_are_found_first() {
        let said = |path: Option<&str>| {
            let launch = Launch::new("python.exe");
            let launch = with_programs(launch, Path::new("engine"), path.map(OsString::from));
            format!("{launch:?}").replace("\\\\", "/")
        };
        assert!(said(Some("other")).contains(r#"("PATH", Some("engine/pandoc;other"))"#));
        assert!(said(None).contains(r#"("PATH", Some("engine/pandoc"))"#));
        assert!(said(None).contains(r#"Some("engine/poppler/Library/bin/pdftotext.exe")"#));
    }
}
