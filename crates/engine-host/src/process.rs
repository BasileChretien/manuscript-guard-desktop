//! The engine's process, in a Windows job object of its own.

use std::ffi::{OsStr, OsString};
use std::io::{self, BufRead, BufReader, Read};
use std::os::windows::io::AsRawHandle;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, ChildStderr, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use win32job::{ExtendedLimitInfo, Job, JobError};

use crate::fault::Fault;
use crate::frames::{FrameError, read_frame, write_frame};

/// No console window opens beside the app's own (Windows' `CREATE_NO_WINDOW`).
const NO_WINDOW: u32 = 0x0800_0000;
/// How often a process that should end soon is looked at.
const PAUSE: Duration = Duration::from_millis(15);
/// How often one that runs is looked at.
const WATCH: Duration = Duration::from_millis(100);
/// How long the last messages and lines of an engine that has ended are waited for.
const DRAIN: Duration = Duration::from_secs(1);
/// How long an engine that was ended is waited for, which takes Windows a moment.
const GONE: Duration = Duration::from_secs(5);
/// The longest piece of the log passed on at once.
const LOG_LINE: u64 = 8192;

/// What to start, where, and what its environment has that the app's has not.
#[derive(Debug, Clone)]
pub struct Launch {
    program: PathBuf,
    args: Vec<OsString>,
    folder: Option<PathBuf>,
    environment: Vec<(OsString, Option<OsString>)>,
}

impl Launch {
    pub fn new(program: impl Into<PathBuf>) -> Self {
        Self { program: program.into(), args: Vec::new(), folder: None, environment: Vec::new() }
    }

    #[must_use]
    pub fn args(mut self, args: impl IntoIterator<Item = impl AsRef<OsStr>>) -> Self {
        self.args.extend(args.into_iter().map(|one| one.as_ref().to_owned()));
        self
    }

    #[must_use]
    pub fn folder(mut self, folder: impl Into<PathBuf>) -> Self {
        self.folder = Some(folder.into());
        self
    }

    #[must_use]
    pub fn set(mut self, name: &str, value: impl Into<OsString>) -> Self {
        self.environment.push((name.into(), Some(value.into())));
        self
    }

    #[must_use]
    pub fn remove(mut self, name: &str) -> Self {
        self.environment.push((name.into(), None));
        self
    }

    fn command(&self) -> Command {
        let mut command = Command::new(&self.program);
        command.args(&self.args).creation_flags(NO_WINDOW);
        command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
        if let Some(folder) = &self.folder {
            command.current_dir(folder);
        }
        for (name, value) in &self.environment {
            match value {
                Some(value) => command.env(name, value),
                None => command.env_remove(name),
            };
        }
        command
    }
}

/// What the engine does, in the order it does it. `Ended` is the last.
#[derive(Debug)]
pub enum Event {
    Message(String),
    /// A line of its log.
    Log(String),
    Ended(Ended),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Ended {
    /// It ended, with this status where Windows gives one.
    Exit(Option<i32>),
    /// It wrote what is no message, so nothing after it could be read, and it was ended.
    Broken(Fault),
}

#[derive(Debug, thiserror::Error)]
pub enum EngineError {
    #[error("{} could not be started: {why}", program.display())]
    Start { program: PathBuf, why: io::Error },
    #[error("the engine could not be put in a job object: {0}")]
    Job(#[from] JobError),
    #[error("the engine was started without its pipes")]
    Pipes,
    #[error("the engine has ended")]
    Gone,
}

/// An engine that runs. Dropped, it is ended at once with every program it started, and so it is
/// if the app crashes, since Windows then closes the app's handles. `finish` is the ordinary end.
pub struct Engine {
    /// What is still to be written. A thread writes it, since an engine that is busy reads nothing
    /// for a while, and neither the next message nor the end can wait for it.
    input: Sender<String>,
    child: Arc<Mutex<Child>>,
    /// Said by whoever watches the process. A program the engine left running can hold the other
    /// end of its input, and a message written there would be lost with no error.
    ended: Arc<AtomicBool>,
    job: Job,
}

impl Engine {
    pub fn start(
        launch: &Launch,
        on: impl Fn(Event) + Send + Sync + 'static,
    ) -> Result<Self, EngineError> {
        let mut limits = ExtendedLimitInfo::new();
        limits.limit_kill_on_job_close();
        let job = Job::create_with_limit_info(&limits)?;
        let started = launch.command().spawn();
        // It joins the job a moment after it starts. The app's own Python starts no program that
        // soon. In a development build a launcher starts it, whose job of its own ends it then.
        let mut child =
            started.map_err(|why| EngineError::Start { program: launch.program.clone(), why })?;
        if let Err(error) = job.assign_process(child.as_raw_handle() as isize) {
            let _ = child.kill();
            return Err(error.into());
        }
        let pipes = (child.stdin.take(), child.stdout.take(), child.stderr.take());
        let (Some(input), Some(output), Some(log)) = pipes else {
            return Err(EngineError::Pipes);
        };
        let (to_write, queue) = channel();
        thread::spawn(move || write_messages(input, &queue));
        let child = Arc::new(Mutex::new(child));
        let says = Arc::new(Says { over: Mutex::new(false), on });
        let logging = {
            let says = Arc::clone(&says);
            thread::spawn(move || read_log(log, &says))
        };
        let reading = {
            let (says, child) = (Arc::clone(&says), Arc::clone(&child));
            thread::spawn(move || read_messages(output, &child, &says))
        };
        let ended = Arc::new(AtomicBool::new(false));
        let (watched, over) = (Arc::clone(&child), Arc::clone(&ended));
        thread::spawn(move || {
            let status = wait(&watched);
            over.store(true, Ordering::Release);
            // Its last lines often say why it ended, so they come before the end. They are not
            // waited for long: a program it left running can hold both pipes open.
            let until = Instant::now() + DRAIN;
            while !(logging.is_finished() && reading.is_finished()) && Instant::now() < until {
                thread::sleep(PAUSE);
            }
            let broken = if reading.is_finished() { reading.join().ok().flatten() } else { None };
            says.say(Event::Ended(broken.map_or(Ended::Exit(status), Ended::Broken)));
        });
        Ok(Self { input: to_write, child, ended, job })
    }

    /// Sends one message, after those sent before it. It does not wait for the engine to read it.
    pub fn send(&self, message: impl Into<String>) -> Result<(), EngineError> {
        if self.ended.load(Ordering::Acquire) {
            return Err(EngineError::Gone);
        }
        self.input.send(message.into()).map_err(|_| EngineError::Gone)
    }

    /// The ordinary end. Once what was sent is written its input is closed, on which it stops its jobs and ends. What
    /// it opened for the person, such as a browser, then stays open. An engine that has not ended
    /// within `grace` is ended with everything it started.
    pub fn finish(self, grace: Duration) {
        let Self { input, child, job, .. } = self;
        if has_ended(&child) {
            // It ended by itself, so it stopped none of its jobs. They end here with `job`, as when
            // it is dropped.
            return;
        }
        drop(input);
        let until = Instant::now() + grace;
        while Instant::now() < until {
            if has_ended(&child) {
                // Where the limit cannot be lifted, dropping the job ends what is left: a browser
                // closed by mistake, and no job left running unseen.
                let _ = job.set_extended_limit_info(&ExtendedLimitInfo::new());
                return;
            }
            thread::sleep(PAUSE);
        }
        end(job, &child);
    }

    /// Ends it at once with everything it started, and comes back once it has ended. Windows ends
    /// what it started in the same stroke, and may take a moment more over it.
    pub fn end(self) {
        end(self.job, &self.child);
    }
}

fn end(job: Job, child: &Mutex<Child>) {
    drop(job);
    let until = Instant::now() + GONE;
    while !has_ended(child) && Instant::now() < until {
        thread::sleep(PAUSE);
    }
}

/// Passes on what the engine does, one event at a time, and nothing after its end.
struct Says<F> {
    over: Mutex<bool>,
    on: F,
}

impl<F: Fn(Event)> Says<F> {
    fn say(&self, event: Event) {
        let mut over = held(&self.over);
        if !*over {
            *over = matches!(event, Event::Ended(_));
            (self.on)(event);
        }
    }
}

/// Writes messages until no more can come, and then closes the engine's input. Where one cannot be
/// written the engine is ending, which whoever watches it says.
fn write_messages(mut input: ChildStdin, queue: &Receiver<String>) {
    for message in queue {
        if write_frame(&mut input, &message).is_err() {
            return;
        }
    }
}

/// Reads messages until there are no more. An engine that writes what is no message is ended, and
/// what was wrong is the answer.
fn read_messages<F: Fn(Event)>(
    output: ChildStdout,
    child: &Mutex<Child>,
    says: &Says<F>,
) -> Option<Fault> {
    let mut output = BufReader::new(output);
    loop {
        match read_frame(&mut output) {
            Ok(Some(body)) => says.say(Event::Message(body)),
            Ok(None) | Err(FrameError::CutShort) => return None,
            Err(error) => {
                let _ = held(child).kill();
                return Some(Fault::from(&error));
            }
        }
    }
}

fn read_log<F: Fn(Event)>(log: ChildStderr, says: &Says<F>) {
    let mut log = BufReader::new(log);
    loop {
        let mut line = Vec::new();
        match log.by_ref().take(LOG_LINE).read_until(b'\n', &mut line) {
            Ok(0) | Err(_) => return,
            Ok(_) => says.say(Event::Log(String::from_utf8_lossy(&line).trim_end().to_owned())),
        }
    }
}

/// Waits for the process to end, and not for its pipes to close, which a program it left running
/// can hold open. The lock is let go between two looks, so that others can end the process.
fn wait(child: &Mutex<Child>) -> Option<i32> {
    loop {
        match held(child).try_wait() {
            Ok(Some(status)) => return status.code(),
            Ok(None) => {}
            Err(_) => return None,
        }
        thread::sleep(WATCH);
    }
}

fn has_ended(child: &Mutex<Child>) -> bool {
    !matches!(held(child).try_wait(), Ok(None))
}

/// The lock, also where a thread that held it panicked: what it guards is a handle, whole either way.
pub(crate) fn held<T>(lock: &Mutex<T>) -> MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(PoisonError::into_inner)
}
