//! The engine started, spoken to and ended, with the stand-in in its place.

// Clippy lets a test stop at once, and does not count the functions the tests share as tests.
#![allow(clippy::unwrap_used, clippy::panic)]

use std::fs::OpenOptions;
use std::path::PathBuf;
use std::sync::mpsc::{Receiver, channel};
use std::time::{Duration, Instant};

use engine_host::{Ended, Engine, EngineError, Event, Fault, Launch};

const SOON: Duration = Duration::from_secs(20);

fn stand_in(args: &[&str]) -> Launch {
    Launch::new(env!("CARGO_BIN_EXE_stand-in")).args(args)
}

fn start(launch: &Launch) -> (Engine, Receiver<Event>) {
    let (to, from) = channel();
    let engine = Engine::start(launch, move |event| {
        let _ = to.send(event);
    });
    (engine.unwrap(), from)
}

fn message(from: &Receiver<Event>) -> String {
    loop {
        match from.recv_timeout(SOON).unwrap() {
            Event::Message(body) => return body,
            Event::Log(_) => {}
            Event::Ended(how) => panic!("it ended: {how:?}"),
        }
    }
}

fn ended(from: &Receiver<Event>) -> Ended {
    loop {
        if let Event::Ended(how) = from.recv_timeout(SOON).unwrap() {
            return how;
        }
    }
}

/// A program the stand-in started, known by the file it holds open.
struct Held(PathBuf);

impl Held {
    fn new(name: &str) -> Self {
        let file = std::env::temp_dir().join(format!("engine-host-{name}-{}", std::process::id()));
        let held = Self(file);
        held.clear();
        held
    }
    fn arg(&self) -> &str {
        self.0.to_str().unwrap()
    }
    fn stop_file(&self) -> PathBuf {
        PathBuf::from(format!("{}.stop", self.arg()))
    }
    fn clear(&self) {
        let _ = std::fs::remove_file(&self.0);
        let _ = std::fs::remove_file(self.stop_file());
    }
    fn runs(&self) -> bool {
        OpenOptions::new().write(true).open(&self.0).is_err()
    }
    fn ends_soon(&self) -> bool {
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

#[test]
fn a_message_goes_and_its_answer_comes_back() {
    let (engine, from) = start(&stand_in(&["echo"]));
    engine.send("{\"論文\":1}").unwrap();
    assert_eq!(message(&from), "{\"論文\":1}");
}

#[test]
fn what_it_logs_is_passed_on() {
    let (_engine, from) = start(&stand_in(&["echo"]));
    assert!(matches!(from.recv_timeout(SOON).unwrap(), Event::Log(line) if line == "ready"));
}

#[test]
fn an_ordinary_close_ends_it_and_leaves_what_it_opened_for_the_person() {
    let held = Held::new("close");
    let (engine, from) = start(&stand_in(&["with-child", held.arg()]));
    engine.send("{}").unwrap();
    message(&from);
    engine.finish(SOON);
    assert_eq!(ended(&from), Ended::Exit(Some(0)));
    assert!(held.runs());
}

#[test]
fn an_engine_that_does_not_end_when_asked_is_ended_with_what_it_started() {
    let (engine, from) = start(&stand_in(&["deaf"]));
    engine.send("{}").unwrap();
    message(&from);
    let asked = Instant::now();
    engine.finish(Duration::from_millis(300));
    ended(&from);
    assert!(asked.elapsed() < Duration::from_secs(30));
}

#[test]
fn an_engine_too_busy_to_read_holds_up_neither_a_message_nor_its_end() {
    let (engine, from) = start(&stand_in(&["busy"]));
    let (done, over) = channel();
    std::thread::spawn(move || {
        engine.send("x".repeat(1_000_000)).unwrap();
        engine.finish(Duration::from_millis(300));
        let _ = done.send(());
    });
    assert!(over.recv_timeout(Duration::from_secs(10)).is_ok());
    ended(&from);
}

#[test]
fn what_was_sent_just_before_the_end_still_arrives() {
    let (engine, from) = start(&stand_in(&["echo"]));
    engine.send("{}").unwrap();
    engine.finish(SOON);
    assert_eq!(message(&from), "{}");
    assert_eq!(ended(&from), Ended::Exit(Some(0)));
}

#[test]
fn dropped_as_when_the_app_crashes_it_takes_everything_with_it() {
    let held = Held::new("drop");
    let (engine, from) = start(&stand_in(&["with-child", held.arg()]));
    engine.send("{}").unwrap();
    message(&from);
    assert!(held.runs());
    drop(engine);
    assert!(held.ends_soon());
}

#[test]
fn what_an_engine_that_crashed_left_running_ends_before_another_starts() {
    let held = Held::new("crash");
    let (engine, from) = start(&stand_in(&["crash", held.arg()]));
    engine.send("{}").unwrap();
    assert_eq!(ended(&from), Ended::Exit(Some(3)));
    assert!(held.runs(), "the crash alone leaves it running");
    drop(engine);
    assert!(held.ends_soon());
}

#[test]
fn closed_after_a_crash_it_leaves_nothing_running_unseen() {
    let held = Held::new("crash-close");
    let (engine, from) = start(&stand_in(&["crash", held.arg()]));
    engine.send("{}").unwrap();
    ended(&from);
    engine.finish(SOON);
    assert!(held.ends_soon());
}

#[test]
fn ended_it_is_no_longer_there_once_the_call_comes_back() {
    let held = Held::new("end");
    let (engine, _from) = start(&stand_in(&["hold", held.arg()]));
    while !held.0.exists() {
        std::thread::sleep(Duration::from_millis(20));
    }
    assert!(held.runs());
    engine.end();
    assert!(!held.runs());
}

#[test]
fn one_that_did_not_end_when_asked_is_gone_too_once_the_call_comes_back() {
    let held = Held::new("finish");
    let (engine, _from) = start(&stand_in(&["hold", held.arg()]));
    while !held.0.exists() {
        std::thread::sleep(Duration::from_millis(20));
    }
    engine.finish(Duration::from_millis(100));
    assert!(!held.runs());
}

#[test]
fn a_message_to_an_engine_that_has_ended_is_an_error() {
    let held = Held::new("late");
    let (engine, from) = start(&stand_in(&["crash", held.arg()]));
    engine.send("{}").unwrap();
    ended(&from);
    assert!(engine.send("{}").is_err());
}

#[test]
fn output_that_is_no_message_ends_it_and_says_so() {
    let (_engine, from) = start(&stand_in(&["chatter"]));
    match ended(&from) {
        Ended::Broken(fault) => {
            assert_eq!(fault.code, "not-a-header");
            assert!(fault.quoted.unwrap().contains("Hello from a library"));
        }
        other => panic!("{other:?}"),
    }
}

#[test]
fn its_environment_is_the_app_s_with_what_the_launch_changes() {
    let launch = stand_in(&["says", "ENGINE_HOST_TEST"]).set("ENGINE_HOST_TEST", "here");
    assert_eq!(message(&start(&launch).1), "here");
    let launch = stand_in(&["says", "PATH"]).remove("PATH");
    assert_eq!(message(&start(&launch).1), "not set");
}

#[test]
fn a_program_that_is_not_there_is_named() {
    let error = Engine::start(&Launch::new("no/such/python.exe"), |_| {}).err().unwrap();
    assert!(matches!(&error, EngineError::Start { .. }));
    let fault = Fault::from(&error);
    assert_eq!(fault.code, "not-started");
    assert!(fault.quoted.unwrap().contains("python.exe"));
}
