//! What the tests of an engine and of its seat share: the stand-in, what it says, and a program it
//! started.

use std::fs::OpenOptions;
use std::path::PathBuf;
use std::sync::mpsc::Receiver;
use std::time::{Duration, Instant};

use engine_host::{Ended, Event, Launch};

pub const SOON: Duration = Duration::from_secs(20);

pub fn stand_in(args: &[&str]) -> Launch {
    Launch::new(env!("CARGO_BIN_EXE_stand-in")).args(args)
}

pub fn message(from: &Receiver<Event>) -> String {
    loop {
        match from.recv_timeout(SOON).unwrap() {
            Event::Message(body) => return body,
            Event::Log(_) => {}
            Event::Ended(how) => panic!("it ended: {how:?}"),
        }
    }
}

pub fn ended(from: &Receiver<Event>) -> Ended {
    loop {
        if let Event::Ended(how) = from.recv_timeout(SOON).unwrap() {
            return how;
        }
    }
}

/// A program the stand-in started, known by the file it holds open.
pub struct Held(pub PathBuf);

impl Held {
    pub fn new(name: &str) -> Self {
        let file = std::env::temp_dir().join(format!("engine-host-{name}-{}", std::process::id()));
        let held = Self(file);
        held.clear();
        held
    }
    pub fn arg(&self) -> &str {
        self.0.to_str().unwrap()
    }
    fn stop_file(&self) -> PathBuf {
        PathBuf::from(format!("{}.stop", self.arg()))
    }
    fn clear(&self) {
        let _ = std::fs::remove_file(&self.0);
        let _ = std::fs::remove_file(self.stop_file());
    }
    pub fn runs(&self) -> bool {
        OpenOptions::new().write(true).open(&self.0).is_err()
    }
    pub fn ends_soon(&self) -> bool {
        let until = Instant::now() + SOON;
        while self.runs() {
            if Instant::now() > until {
                return false;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        true
    }
}

impl Drop for Held {
    fn drop(&mut self) {
        let _ = std::fs::write(self.stop_file(), "");
        self.ends_soon();
        self.clear();
    }
}
