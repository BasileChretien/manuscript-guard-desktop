//! Two engines at once, each in a seat of its own, with the stand-in in the place of both.

// Clippy lets a test stop at once, and does not count the functions the tests share as tests.
#![allow(clippy::unwrap_used, clippy::panic)]

mod common;

use std::sync::mpsc::{Receiver, channel};
use std::time::Duration;

use common::{Held, SOON, ended, message, stand_in};
use engine_host::{Ended, EngineError, Event, Launch, Seat};

fn sit(seat: &Seat, launch: &Launch) -> Receiver<Event> {
    let (to, from) = channel();
    seat.start(launch, move |event| {
        let _ = to.send(event);
    })
    .unwrap();
    from
}

#[test]
fn a_message_goes_to_the_engine_of_its_seat_alone() {
    let (one, other) = (Seat::default(), Seat::default());
    let from_one = sit(&one, &stand_in(&["echo"]));
    let from_other = sit(&other, &stand_in(&["echo"]));
    one.send("1").unwrap();
    other.send("2").unwrap();
    assert_eq!(message(&from_one), "1");
    assert_eq!(message(&from_other), "2");
}

#[test]
fn a_new_engine_ends_the_one_before_it_in_its_seat_and_no_other() {
    let held = Held::new("seat-before");
    let (one, other) = (Seat::default(), Seat::default());
    let beside = sit(&other, &stand_in(&["echo"]));
    let before = sit(&one, &stand_in(&["with-child", held.arg()]));
    one.send("{}").unwrap();
    message(&before);

    let after = sit(&one, &stand_in(&["echo"]));
    ended(&before);
    assert!(held.ends_soon(), "what the one before had started goes with it");
    one.send("new").unwrap();
    assert_eq!(message(&after), "new");
    other.send("still here").unwrap();
    assert_eq!(message(&beside), "still here");
}

#[test]
fn an_engine_ended_in_its_seat_takes_what_it_started_and_leaves_the_other() {
    let held = Held::new("seat-end");
    let (one, other) = (Seat::default(), Seat::default());
    let from_one = sit(&one, &stand_in(&["with-child", held.arg()]));
    let from_other = sit(&other, &stand_in(&["echo"]));
    one.send("{}").unwrap();
    message(&from_one);

    one.end();
    ended(&from_one);
    assert!(held.ends_soon());
    other.send("still here").unwrap();
    assert_eq!(message(&from_other), "still here");
}

#[test]
fn an_engine_closed_in_its_seat_leaves_what_it_opened_for_the_person() {
    let held = Held::new("seat-finish");
    let seat = Seat::default();
    let from = sit(&seat, &stand_in(&["with-child", held.arg()]));
    seat.send("{}").unwrap();
    message(&from);
    seat.finish(SOON);
    assert_eq!(ended(&from), Ended::Exit(Some(0)));
    assert!(held.runs());
}

#[test]
fn an_empty_seat_takes_no_message_and_has_nothing_to_end() {
    let seat = Seat::default();
    let refused = |seat: &Seat| matches!(seat.send("{}"), Err(EngineError::Gone));
    assert!(refused(&seat));
    seat.end();
    seat.finish(Duration::ZERO);

    let from = sit(&seat, &stand_in(&["echo"]));
    seat.send("{}").unwrap();
    assert_eq!(message(&from), "{}");
    seat.end();
    assert!(refused(&seat));
}
