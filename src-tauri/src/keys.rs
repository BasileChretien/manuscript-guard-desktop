//! The person's keys for AI providers, in the Windows Credential Manager. The window gives a key
//! once, as it is typed, and is never given one back. It asks whether there is one, and it sends the
//! request of a job that needs keys with an address in the place of each, which is changed for the
//! key here. So a key is in no file, no log and no project, and in the engine only for that job.

use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};
use std::thread::sleep;
use std::time::Duration;

use engine_host::Fault;
use keyring_core::api::CredentialStoreApi;
use keyring_core::{Entry, Error};
use serde::Deserialize;
use serde_json::Value;
use tauri::State;
use windows_native_keyring_store::Store;
use zeroize::Zeroizing;

use crate::engine::Running;

/// What Windows lists the app's keys under.
const NAME: &str = "manuscript-guard";
/// The longest key that is kept: Windows takes 2,560 bytes, two for each character.
const LONGEST: usize = 1280;

/// Windows can undo a change it said was made, when a credential of any program's is written at the
/// same moment. With five programs writing without a pause, a key taken out was back in 1 of 11
/// tries, a new one was gone in 1 of 25 and one replaced was the old one again in 1 of 60, each
/// within 154 ms (measured on 2026-12-24). So the app changes one key at a time, looks at it this
/// often and this many times, and makes the change again where it did not last.
const PAUSE: Duration = Duration::from_millis(25);
const LOOKS: u32 = 12;
const TRIES: u32 = 8;
static TURN: Mutex<()> = Mutex::new(());

/// Which key: the variable the engine names it by, and the address it is sent to. The variable is
/// not enough. Moonshot's two services share one and are at two addresses, and a paper can name any
/// address for a provider it adds, so a key goes only where the person gave it for.
#[derive(Deserialize)]
pub struct Place {
    variable: String,
    address: String,
}

/// The keys of one application, under its name.
pub struct Keys {
    name: String,
}

impl Default for Keys {
    fn default() -> Self {
        Self::under(NAME)
    }
}

impl Keys {
    fn under(name: &str) -> Self {
        Self { name: name.to_owned() }
    }

    /// Does `what` with the place of a key, alone.
    fn at<T>(&self, place: &Place, what: impl FnOnce(&Entry) -> Result<T, Error>) -> Kept<T> {
        let _turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
        let target = format!("{} {} {}", self.name, place.variable, place.address);
        // `local`: the key stays on this computer. By default it would follow the person's Windows
        // profile to others.
        let how = HashMap::from([("target", target.as_str()), ("persistence", "local")]);
        let entry = Store::new().and_then(|store| store.build(&self.name, "", Some(&how)));
        match entry.and_then(|entry| what(&entry)) {
            Ok(found) => Ok(Some(found)),
            Err(Error::NoEntry) => Ok(None),
            // As it is displayed. Written for a programmer, an error can hold what was read.
            Err(error) => Err(Fault::new("no-store", Some(error.to_string()))),
        }
    }

    fn change(
        &self,
        place: &Place,
        change: impl Fn(&Entry) -> Result<(), Error>,
        made: impl Fn(&Entry) -> Result<bool, Error>,
    ) -> Result<(), Fault> {
        match self.at(place, |entry| lasting(|| change(entry), || made(entry)))? {
            Some(true) => Ok(()),
            _ => Err(Fault::new("not-changed", None)),
        }
    }

    fn keep(&self, place: &Place, typed: &str) -> Result<(), Fault> {
        let key = typed.trim();
        if key.is_empty() || key.len() > LONGEST || !key.chars().all(|one| one.is_ascii_graphic()) {
            return Err(Fault::new("not-a-key", None));
        }
        let same = |entry: &Entry| Ok(*Zeroizing::new(entry.get_password()?) == key);
        self.change(place, |entry| entry.set_password(key), same)
    }

    fn holds(&self, place: &Place) -> Result<bool, Fault> {
        self.at(place, Entry::get_attributes).map(|found| found.is_some())
    }

    fn forget(&self, place: &Place) -> Result<(), Fault> {
        let gone = |entry: &Entry| match entry.get_attributes() {
            Err(Error::NoEntry) => Ok(true),
            found => found.map(|_| false),
        };
        self.change(place, Entry::delete_credential, gone)
    }

    /// `message`, a request to run a job whose `keys` give the address of each, with the keys in
    /// their place. Where one is not kept nothing is sent, and the window is told which.
    fn put_in(&self, message: &str) -> Result<String, Fault> {
        let no_run = || Fault::new("no-run", None);
        let mut message: Value = serde_json::from_str(message).map_err(|_| no_run())?;
        if message["method"] != "run" {
            return Err(no_run());
        }
        let keys = message.pointer_mut("/params/keys").and_then(Value::as_object_mut);
        for (variable, value) in keys.ok_or_else(no_run)? {
            let address = value.as_str().ok_or_else(no_run)?.to_owned();
            let place = Place { variable: variable.clone(), address };
            let key = self.at(&place, |entry| entry.get_password().map(Zeroizing::new))?;
            let key = key.ok_or_else(|| Fault::new("no-key", Some(variable.clone())))?;
            *value = Value::String(key.to_string());
        }
        Ok(message.to_string())
    }
}

type Kept<T> = Result<Option<T>, Fault>;

/// Makes a change until it lasts, and answers whether it did. That there is no such key is an answer
/// here, not an error: it is what taking one out twice says, and what a key just undone does.
fn lasting(
    mut change: impl FnMut() -> Result<(), Error>,
    mut made: impl FnMut() -> Result<bool, Error>,
) -> Result<bool, Error> {
    fn or_none<T: Default>(done: Result<T, Error>) -> Result<T, Error> {
        if matches!(done, Err(Error::NoEntry)) { Ok(T::default()) } else { done }
    }
    'again: for _ in 0..TRIES {
        or_none(change())?;
        for _ in 0..LOOKS {
            if !or_none(made())? {
                continue 'again;
            }
            sleep(PAUSE);
        }
        return Ok(true);
    }
    Ok(false)
}

/// Keeps a key the person typed, in place of the one there was.
#[tauri::command(async)]
pub fn key_keep(keys: State<'_, Keys>, place: Place, key: String) -> Result<(), Fault> {
    keys.keep(&place, &Zeroizing::new(key))
}

/// Whether there is a key at each place, in their order. This is all the window learns of one.
#[tauri::command(async)]
pub fn keys_held(keys: State<'_, Keys>, places: Vec<Place>) -> Result<Vec<bool>, Fault> {
    places.iter().map(|place| keys.holds(place)).collect()
}

/// Takes a key out of Windows, where there is one.
#[tauri::command(async)]
pub fn key_forget(keys: State<'_, Keys>, place: Place) -> Result<(), Fault> {
    keys.forget(&place)
}

/// Sends the engine a request to run a job with the keys it names.
#[tauri::command(async)]
pub fn engine_run_with_keys(
    running: State<'_, Running>,
    keys: State<'_, Keys>,
    message: String,
) -> Result<(), Fault> {
    running.send(keys.put_in(&message)?)
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::cell::Cell;
    use std::ops::Deref;
    use std::sync::atomic::{AtomicU32, Ordering};

    use serde_json::json;

    use super::*;

    const KEY: &str = "invented-0123456789-abcdefghij";
    const VARIABLE: &str = "MISTRAL_API_KEY";
    const ADDRESS: &str = "https://api.mistral.ai/v1";

    fn place(variable: &str, address: &str) -> Place {
        Place { variable: variable.into(), address: address.into() }
    }

    /// Keys under a name no other test has, and not the app's: taken out of Windows at the end, of a
    /// test that fails too.
    struct Own(Keys);

    impl Own {
        fn new() -> Self {
            static NEXT: AtomicU32 = AtomicU32::new(0);
            let (process, next) = (std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed));
            Self(Keys::under(&format!("manuscript-guard test {process}-{next}")))
        }

        fn raw(&self) -> Entry {
            let target = format!("{} {VARIABLE} {ADDRESS}", self.name);
            let how = HashMap::from([("target", target.as_str())]);
            Store::new().unwrap().build("", "", Some(&how)).unwrap()
        }
    }

    impl Deref for Own {
        type Target = Keys;

        fn deref(&self) -> &Keys {
            &self.0
        }
    }

    impl Drop for Own {
        fn drop(&mut self) {
            let forgotten = self.0.forget(&place(VARIABLE, ADDRESS));
            assert!(forgotten.is_ok() || std::thread::panicking(), "a test left a key in Windows");
        }
    }

    fn run(keys: &Value) -> String {
        json!({"jsonrpc": "2.0", "id": 7, "method": "run",
               "params": {"command": "review", "values": {"run": true}, "keys": keys}})
        .to_string()
    }

    #[test]
    fn a_key_is_put_in_a_run_and_only_for_the_address_it_was_given_for() {
        let keys = Own::new();
        let asked = run(&json!({VARIABLE: ADDRESS}));
        assert_eq!(keys.put_in(&asked), Err(Fault::new("no-key", Some(VARIABLE.into()))));

        keys.keep(&place(VARIABLE, ADDRESS), &format!("  {KEY}\r\n")).unwrap();
        let sent: Value = serde_json::from_str(&keys.put_in(&asked).unwrap()).unwrap();
        let mut expected: Value = serde_json::from_str(&asked).unwrap();
        expected["params"]["keys"][VARIABLE] = KEY.into();
        assert_eq!(sent, expected);

        for (variable, address) in [(VARIABLE, "https://elsewhere.example/v1"), ("OTHER", ADDRESS)]
        {
            let refused = keys.put_in(&run(&json!({variable: address})));
            assert_eq!(refused, Err(Fault::new("no-key", Some(variable.into()))));
            assert!(!keys.holds(&place(variable, address)).unwrap());
        }
    }

    #[test]
    fn a_key_goes_in_no_other_message() {
        let keys = Own::new();
        keys.keep(&place(VARIABLE, ADDRESS), KEY).unwrap();
        let asked: Value = serde_json::from_str(&run(&json!({VARIABLE: ADDRESS}))).unwrap();
        let mut another = asked.clone();
        another["method"] = "capabilities".into();
        let mut not_an_address = asked.clone();
        not_an_address["params"]["keys"][VARIABLE] = 7.into();
        let mut none = asked;
        none["params"].as_object_mut().unwrap().remove("keys");
        let messages = [another, not_an_address, none].map(|one| one.to_string());
        for message in messages.iter().map(String::as_str).chain(["", "[]", "not json"]) {
            assert_eq!(keys.put_in(message), Err(Fault::new("no-run", None)), "{message}");
        }
    }

    #[test]
    fn a_key_is_replaced_and_then_forgotten() {
        let keys = Own::new();
        let at = place(VARIABLE, ADDRESS);
        assert!(!keys.holds(&at).unwrap());
        keys.keep(&at, "invented-first").unwrap();
        keys.keep(&at, KEY).unwrap();
        assert!(keys.holds(&at).unwrap());
        assert_eq!(keys.raw().get_password().unwrap(), KEY);
        keys.forget(&at).unwrap();
        assert!(!keys.holds(&at).unwrap());
        assert!(matches!(keys.raw().get_password(), Err(Error::NoEntry)));
        keys.forget(&at).unwrap();
    }

    /// What Windows does when another program writes at the same moment (`PAUSE`), played out: the
    /// change is undone after some looks, some times over, and then looked at finds `then`.
    fn undone(times: u32, after: u32, then: fn() -> Result<bool, Error>) -> (bool, u32) {
        let (changes, looks) = (Cell::new(0), Cell::new(0));
        let change = || {
            changes.set(changes.get() + 1);
            looks.set(0);
            Ok(())
        };
        let made = || {
            looks.set(looks.get() + 1);
            if changes.get() > times || looks.get() <= after { Ok(true) } else { then() }
        };
        (lasting(change, made).unwrap(), changes.get())
    }

    #[test]
    fn a_change_windows_undoes_is_made_again() {
        // A key taken out or replaced is found as it was; a new one that is lost is not found.
        for then in [|| Ok(false), || Err(Error::NoEntry)] {
            assert_eq!(undone(0, 0, then), (true, 1));
            assert_eq!(undone(1, 0, then), (true, 2));
            assert_eq!(undone(3, 5, then), (true, 4));
            assert_eq!(undone(1, LOOKS - 1, then), (true, 2));
            assert_eq!(undone(u32::MAX, 2, then), (false, TRIES));
        }
    }

    #[test]
    fn windows_keeps_a_key_on_this_computer_only() {
        let keys = Own::new();
        keys.keep(&place(VARIABLE, ADDRESS), KEY).unwrap();
        assert_eq!(keys.raw().get_attributes().unwrap()["persistence"], "Local");
    }

    #[test]
    fn what_is_no_key_is_not_kept_and_not_said_back() {
        let keys = Own::new();
        let at = place(VARIABLE, ADDRESS);
        let long = "k".repeat(LONGEST + 1);
        for typed in ["", " \n", "invented key", "invented\u{e9}", "invented\0", &long] {
            assert_eq!(keys.keep(&at, typed), Err(Fault::new("not-a-key", None)), "{typed:?}");
        }
        assert!(!keys.holds(&at).unwrap());
        keys.keep(&at, &long[1..]).unwrap();
    }

    #[test]
    fn a_fault_says_nothing_of_what_windows_held() {
        let keys = Own::new();
        // Half of a character is no text, so it cannot be read as a key.
        keys.raw().set_secret(b"invented-by-another-program").unwrap();
        let fault = keys.put_in(&run(&json!({VARIABLE: ADDRESS}))).unwrap_err();
        assert_eq!(fault.code, "no-store");
        let told = serde_json::to_string(&fault).unwrap();
        assert!(!told.contains("invented") && !told.contains("105, 110"), "{told}");
    }

    #[test]
    fn the_catalogue_has_words_for_every_fault() {
        let words: Value = serde_json::from_str(include_str!("../../locales/en/app.json")).unwrap();
        let source = include_str!("keys.rs").split("mod tests").next().unwrap();
        let codes: Vec<_> = source.split("Fault::new(\"").skip(1).collect();
        assert_eq!(codes.len(), 5);
        for code in codes.iter().map(|rest| rest.split('"').next().unwrap()) {
            assert!(words["keys"]["faults"][code].is_string(), "{code}");
        }
    }
}
