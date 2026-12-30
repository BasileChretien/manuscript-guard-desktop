//! The person's keys for AI providers, in the Windows Credential Manager. The window gives a key
//! once, as it is typed, and is never given one back. It asks whether there is one, and it sends the
//! request of a job, or of a turn of the assistant, with the variable and the address of each key it
//! needs, to which the key is added here. The engine uses a key at its address alone, and has it only
//! for that job or that turn.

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
/// address for a provider it adds, so a key goes only where the person gave it for. As a request
/// names it, with nothing more: what else it said would reach the engine beside the key.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Place {
    variable: String,
    address: String,
}

impl Place {
    pub fn new(variable: &str, address: &str) -> Self {
        Self { variable: variable.to_owned(), address: address.to_owned() }
    }

    /// What Windows lists the key under. Windows takes `/Team` and `/team` for one name, and a server
    /// may not, so a capital is marked.
    fn target(&self, name: &str) -> String {
        let marked = self.address.chars().flat_map(|one| {
            let marks = one.is_uppercase() || matches!(one, '^' | ' ');
            marks.then_some('^').into_iter().chain([one])
        });
        format!("{name} {} {}", self.variable, marked.collect::<String>())
    }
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
        let target = place.target(&self.name);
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

    pub fn keep(&self, place: &Place, typed: &str) -> Result<(), Fault> {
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

    /// `message`, a request to run a job or for a turn of the assistant, with the key added to each
    /// place in its `keys`. Where one is not kept nothing is sent, and the window is told which.
    ///
    /// Either carries `agreed`, for which the engine sends only what the person was shown. And it is
    /// a request as JSON-RPC has them: an engine writes one that is not in its log, whole, and the
    /// window is given the log.
    fn put_in(&self, message: &str) -> Result<String, Fault> {
        let no_run = || Fault::new("no-run", None);
        let mut message: Value = serde_json::from_str(message).map_err(|_| no_run())?;
        let named = message["id"].is_u64() || message["id"].is_string();
        let agreed = match message["method"].as_str() {
            Some("run") => &message["params"]["values"]["agreed"],
            Some("assistant/turn") => &message["params"]["agreed"],
            _ => &Value::Null,
        };
        let agreed = agreed.as_str().is_some_and(|one| !one.is_empty());
        if message["jsonrpc"] != "2.0" || !named || !agreed {
            return Err(no_run());
        }
        let keys = message.pointer_mut("/params/keys").and_then(Value::as_array_mut);
        for one in keys.ok_or_else(no_run)? {
            let place = Place::deserialize(&*one).ok().filter(|_| one.is_object());
            let place = place.ok_or_else(no_run)?;
            let key = self.at(&place, |entry| entry.get_password().map(Zeroizing::new))?;
            let key = key.ok_or_else(|| Fault::new("no-key", Some(place.variable)))?;
            one["key"] = Value::String(key.to_string());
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

/// Sends the engine a request to run a job, or for a turn of the assistant, with the keys it names.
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
            let target = Place::new(VARIABLE, ADDRESS).target(&self.name);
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
            let forgotten = self.0.forget(&Place::new(VARIABLE, ADDRESS));
            assert!(forgotten.is_ok() || std::thread::panicking(), "a test left a key in Windows");
        }
    }

    fn asked(variable: &str, address: &str) -> Value {
        json!({"jsonrpc": "2.0", "id": 7, "method": "run", "params": {
            "command": "review", "values": {"run": true, "yes": true, "agreed": "a fingerprint"},
            "keys": [{"variable": variable, "address": address}]}})
    }

    /// A turn of the assistant, whose yes stands beside its conversation.
    fn a_turn(variable: &str, address: &str) -> Value {
        json!({"jsonrpc": "2.0", "id": 8, "method": "assistant/turn", "params": {
            "conversation": "5f0c", "model": "mistral/a-model", "said": "Is it complete?",
            "agreed": "a fingerprint", "leave_out": [], "letters": [],
            "keys": [{"variable": variable, "address": address}]}})
    }

    #[test]
    fn a_key_is_put_in_a_turn_of_the_assistant_on_the_same_conditions() {
        let keys = Own::new();
        let mut turn = a_turn(VARIABLE, ADDRESS);
        let refused = keys.put_in(&turn.to_string());
        assert_eq!(refused, Err(Fault::new("no-key", Some(VARIABLE.into()))));
        keys.keep(&Place::new(VARIABLE, ADDRESS), KEY).unwrap();
        let sent: Value = serde_json::from_str(&keys.put_in(&turn.to_string()).unwrap()).unwrap();
        turn["params"]["keys"][0]["key"] = KEY.into();
        assert_eq!(sent, turn);

        // A turn nobody said yes to, and one whose yes stands where that of a run does: the engine
        // would not see it. The other requests of the assistant take no key.
        let mut elsewhere = a_turn(VARIABLE, ADDRESS);
        elsewhere["params"]["values"] = json!({"agreed": "a fingerprint"});
        elsewhere["params"]["agreed"] = Value::Null;
        let mut a_run = asked(VARIABLE, ADDRESS);
        a_run["params"]["agreed"] = "a fingerprint".into();
        a_run["params"]["values"]["agreed"] = Value::Null;
        let mut unsaid = a_turn(VARIABLE, ADDRESS);
        unsaid["params"]["agreed"] = "".into();
        let mut begins = a_turn(VARIABLE, ADDRESS);
        begins["method"] = "assistant/begin".into();
        for message in [elsewhere, a_run, unsaid, begins] {
            let refused = keys.put_in(&message.to_string());
            assert_eq!(refused, Err(Fault::new("no-run", None)), "{message}");
        }
    }

    #[test]
    fn a_key_is_put_in_a_run_and_only_for_the_address_it_was_given_for() {
        let keys = Own::new();
        let mut asked_of = asked(VARIABLE, ADDRESS);
        let refused = keys.put_in(&asked_of.to_string());
        assert_eq!(refused, Err(Fault::new("no-key", Some(VARIABLE.into()))));

        keys.keep(&Place::new(VARIABLE, ADDRESS), &format!("  {KEY}\r\n")).unwrap();
        let sent: Value =
            serde_json::from_str(&keys.put_in(&asked_of.to_string()).unwrap()).unwrap();
        asked_of["params"]["keys"][0]["key"] = KEY.into();
        assert_eq!(sent, asked_of);

        let another_case = ADDRESS.replace("v1", "V1");
        let elsewhere = "https://elsewhere.example/v1";
        for (variable, address) in
            [(VARIABLE, elsewhere), (VARIABLE, &another_case), ("OTHER", ADDRESS)]
        {
            let refused = keys.put_in(&asked(variable, address).to_string());
            assert_eq!(refused, Err(Fault::new("no-key", Some(variable.into()))));
            assert!(!keys.holds(&Place::new(variable, address)).unwrap());
        }
    }

    #[test]
    fn a_key_goes_in_no_other_message() {
        let keys = Own::new();
        keys.keep(&Place::new(VARIABLE, ADDRESS), KEY).unwrap();
        // Another request, two that the engine would write in its log, a run nobody said yes to, and
        // places that are none or say more.
        for (at, what) in [
            ("/method", json!("capabilities")),
            ("/jsonrpc", json!("1.0")),
            ("/id", json!([1])),
            ("/id", Value::Null),
            ("/params/values/agreed", Value::Null),
            ("/params/values/agreed", json!("")),
            ("/params/keys", Value::Null),
            ("/params/keys/0/address", json!(7)),
            ("/params/keys/0", json!({"variable": VARIABLE, "address": ADDRESS, "key": "a"})),
            ("/params/keys/0", json!(VARIABLE)),
            ("/params/keys/0", json!([VARIABLE, ADDRESS])),
        ] {
            let mut message = asked(VARIABLE, ADDRESS);
            *message.pointer_mut(at).unwrap() = what;
            let refused = keys.put_in(&message.to_string());
            assert_eq!(refused, Err(Fault::new("no-run", None)), "{message}");
        }
        for message in ["", "[]", "7", "not json"] {
            assert_eq!(keys.put_in(message), Err(Fault::new("no-run", None)), "{message}");
        }
    }

    #[test]
    fn a_key_is_replaced_and_then_forgotten() {
        let keys = Own::new();
        let at = Place::new(VARIABLE, ADDRESS);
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
        keys.keep(&Place::new(VARIABLE, ADDRESS), KEY).unwrap();
        assert_eq!(keys.raw().get_attributes().unwrap()["persistence"], "Local");
    }

    #[test]
    fn what_is_no_key_is_not_kept_and_not_said_back() {
        let keys = Own::new();
        let at = Place::new(VARIABLE, ADDRESS);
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
        let fault = keys.put_in(&asked(VARIABLE, ADDRESS).to_string()).unwrap_err();
        assert_eq!(fault.code, "no-store");
        let told = serde_json::to_string(&fault).unwrap();
        assert!(!told.contains("invented") && !told.contains("105, 110"), "{told}");
    }

    #[test]
    fn the_catalogue_has_words_for_every_fault() {
        let words: Value = serde_json::from_str(include_str!("../../locales/en/app.json")).unwrap();
        for (file, faults) in [
            (include_str!("keys.rs"), 5),
            (include_str!("openrouter.rs"), 7),
            (include_str!("ollama.rs"), 1),
        ] {
            let source = file.split("mod tests").next().unwrap();
            let codes: Vec<_> = source.split("Fault::new(\"").skip(1).collect();
            assert_eq!(codes.len(), faults);
            for code in codes.iter().map(|rest| rest.split('"').next().unwrap()) {
                assert!(words["keys"]["faults"][code].is_string(), "{code}");
            }
        }
        assert_eq!(LONGEST, 1280);
        assert!(words["keys"]["faults"]["not-a-key"].as_str().unwrap().contains("1,280"));
    }
}
