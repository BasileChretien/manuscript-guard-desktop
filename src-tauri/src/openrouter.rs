//! OpenRouter's sign-in: its page opens in the person's browser, and the key it makes for the app
//! goes to the Credential Manager. OAuth with PKCE, as its own guide says (read on 2026-12-24):
//! the browser brings a code back to a port of this computer, and a secret that never left the app
//! is needed to change that code for the key. The window is told only that it is done.

use std::error::Error;
use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use engine_host::Fault;
use reqwest::Url;
use reqwest::redirect::Policy;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Notify;
use tokio::task::JoinSet;
use tokio::time::{sleep, timeout};
use zeroize::Zeroizing;

use crate::keys::{Keys, Place};

const SITE: &str = "https://openrouter.ai";
/// Where the engine sends a request for OpenRouter, and the variable it names the key by.
const VARIABLE: &str = "OPENROUTER_API_KEY";
const ADDRESS: &str = "https://openrouter.ai/api/v1";
/// What OpenRouter lists the key as, among the person's own.
const LABEL: &str = "manuscript-guard";
/// How long the code lives, by OpenRouter's guide.
const LIMIT: Duration = Duration::from_secs(600);
/// How long a browser is given to say what it asks, and OpenRouter to answer.
const PATIENCE: Duration = Duration::from_secs(30);
/// The most of a request that is read: a browser's is one or two thousand bytes.
const HEAD: usize = 16 * 1024;

/// The sign-in that waits, where one does: a second one ends it, and so does the person.
#[derive(Default)]
pub struct Waiting(Notify);

/// What the page the browser is left on says, in the app's language: the shell has no words.
#[derive(Clone, Deserialize)]
pub struct Page {
    title: String,
    done: String,
    refused: String,
}

#[tauri::command]
pub async fn openrouter_sign_in(
    app: AppHandle,
    waiting: State<'_, Waiting>,
    page: Page,
) -> Result<(), Fault> {
    waiting.0.notify_waiters();
    let open = |url: &str| app.opener().open_url(url, None::<&str>).map_err(|why| why.to_string());
    let key = tokio::select! {
        key = sign_in(SITE, LIMIT, &page, open) => key?,
        () = waiting.0.notified() => return Err(Fault::new("stopped", None)),
    };
    let place = Place::new(VARIABLE, ADDRESS);
    let kept = tauri::async_runtime::spawn_blocking(move || app.state::<Keys>().keep(&place, &key));
    kept.await.map_err(|why| Fault::new("no-store", Some(why.to_string())))?
}

#[tauri::command]
pub fn openrouter_stop(waiting: State<'_, Waiting>) {
    waiting.0.notify_waiters();
}

/// A secret no one can guess, in the letters PKCE allows.
fn secret() -> Result<Zeroizing<String>, Fault> {
    let mut bytes = Zeroizing::new([0_u8; 32]);
    getrandom::fill(bytes.as_mut()).map_err(|why| Fault::new("no-page", Some(why.to_string())))?;
    Ok(Zeroizing::new(URL_SAFE_NO_PAD.encode(bytes.as_ref())))
}

async fn sign_in(
    site: &str,
    limit: Duration,
    page: &Page,
    open: impl FnOnce(&str) -> Result<(), String>,
) -> Result<Zeroizing<String>, Fault> {
    let no_page = |why: String| Fault::new("no-page", Some(why));
    let listener = TcpListener::bind(("127.0.0.1", 0)).await.map_err(|e| no_page(e.to_string()))?;
    let port = listener.local_addr().map_err(|why| no_page(why.to_string()))?.port();
    let (verifier, state) = (secret()?, secret()?);
    let asked = [
        ("callback_url", format!("http://localhost:{port}/callback")),
        ("code_challenge", URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))),
        ("code_challenge_method", "S256".to_owned()),
        ("state", state.to_string()),
        ("key_label", LABEL.to_owned()),
    ];
    let url = Url::parse_with_params(&format!("{site}/auth"), &asked);
    open(url.map_err(|why| no_page(why.to_string()))?.as_str()).map_err(no_page)?;
    let came = timeout(limit, came_back(&listener, &state, page)).await;
    let code = came.map_err(|_| Fault::new("late", None))?;
    exchange(site, &code, &verifier).await
}

/// Waits for the browser to bring the code. Each connection is read on its own: a browser opens
/// some it never uses, and any program of this computer can open one, which ends nothing.
async fn came_back(listener: &TcpListener, state: &str, page: &Page) -> Zeroizing<String> {
    let mut open = JoinSet::new();
    loop {
        tokio::select! {
            // What comes is looked at in the branch: one that does not match is not asked again
            // until the other branch has had something.
            accepted = listener.accept() => match accepted {
                Ok((stream, _)) => {
                    let (state, page) = (state.to_owned(), page.clone());
                    open.spawn(async move {
                        timeout(PATIENCE, answer(stream, &state, &page)).await.ok().flatten()
                    });
                }
                Err(_) => sleep(Duration::from_millis(50)).await,
            },
            Some(ended) = open.join_next() => {
                if let Ok(Some(code)) = ended {
                    return code;
                }
            }
        }
    }
}

/// Reads what a connection asks, and answers it with a page. It gives the code, where it is the
/// browser that brings it.
async fn answer(mut stream: TcpStream, state: &str, page: &Page) -> Option<Zeroizing<String>> {
    let mut head = Zeroizing::new(Vec::new());
    while !head.windows(4).any(|four| four == b"\r\n\r\n") {
        if head.len() > HEAD || stream.read_buf(&mut *head).await.ok()? == 0 {
            return None;
        }
    }
    let code = brought(&head, state);
    let (status, text) =
        if code.is_some() { ("200 OK", &page.done) } else { ("404 Not Found", &page.refused) };
    let body = format!(
        "<!doctype html><meta charset=\"utf-8\"><title>{0}</title><h1>{0}</h1><p>{1}</p>",
        escaped(&page.title),
        escaped(text)
    );
    let answer = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n\
         Content-Security-Policy: default-src 'none'\r\nReferrer-Policy: no-referrer\r\n\
         Cache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    // Where the browser is gone, the code has come all the same.
    let _ = stream.write_all(answer.as_bytes()).await;
    let _ = stream.shutdown().await;
    code
}

/// The code a request brought, with the state this sign-in was begun with. OpenRouter gives none back
/// where the person refused, so that a refusal is a request like any other: it ends nothing.
fn brought(head: &[u8], state: &str) -> Option<Zeroizing<String>> {
    let line = std::str::from_utf8(head).ok()?.lines().next()?;
    let target = line.strip_prefix("GET ")?.split(' ').next()?;
    let url = Url::parse("http://localhost").ok()?.join(target).ok()?;
    if url.path() != "/callback" {
        return None;
    }
    let of = |name| url.query_pairs().find(|(key, _)| key == name).map(|(_, value)| value);
    let code = of("code").filter(|_| of("state").as_deref() == Some(state))?;
    Some(Zeroizing::new(code.into_owned()))
}

fn escaped(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

/// The first cause of what went wrong. What stands above it can name the address that was asked.
fn cause(why: &dyn Error) -> String {
    why.source().map_or_else(|| why.to_string(), cause)
}

async fn exchange(site: &str, code: &str, verifier: &str) -> Result<Zeroizing<String>, Fault> {
    #[derive(Deserialize)]
    struct Made {
        key: String,
    }
    let unreachable = |why: reqwest::Error| Fault::new("unreachable", Some(cause(&why)));
    // A redirect would carry the code and the secret to an address nobody agreed to.
    let client = reqwest::Client::builder().redirect(Policy::none()).timeout(PATIENCE).build();
    let asked = serde_json::json!({
        "code": code, "code_verifier": verifier, "code_challenge_method": "S256",
    });
    let request =
        client.map_err(unreachable)?.post(format!("{site}/api/v1/auth/keys")).json(&asked);
    let answer = request.send().await.map_err(unreachable)?;
    let status = answer.status();
    // Its number alone: what it wrote could quote the code, or the key.
    let no_key = || Fault::new("no-key-made", Some(status.as_u16().to_string()));
    if !status.is_success() {
        return Err(no_key());
    }
    let made: Made = answer.json().await.map_err(|_| no_key())?;
    Ok(Zeroizing::new(made.key))
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::collections::HashMap;
    use std::io::{Read, Write};
    use std::net::TcpStream as Plain;
    use std::sync::mpsc;
    use std::thread;

    use serde_json::{Value, json};

    use super::*;

    const KEY: &str = "invented-openrouter-key";

    fn page() -> Page {
        Page { title: "A <title>".into(), done: "It is done".into(), refused: "Refused".into() }
    }

    /// Asks this computer for `target`, as a browser does, and gives what came back.
    fn get(port: u16, target: &str) -> String {
        let mut stream = Plain::connect(("127.0.0.1", port)).unwrap();
        write!(stream, "GET {target} HTTP/1.1\r\nHost: localhost\r\n\r\n").unwrap();
        let mut said = String::new();
        stream.read_to_string(&mut said).unwrap();
        said
    }

    /// A stand-in for OpenRouter on this computer, which answers one exchange and tells what it was
    /// asked.
    fn stand_in(status: &'static str, body: String) -> (String, mpsc::Receiver<(String, Value)>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let site = format!("http://{}", listener.local_addr().unwrap());
        let (tell, asked) = mpsc::channel();
        thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut read = Vec::new();
            let (head, sent) = loop {
                let mut some = [0; 4096];
                let count = stream.read(&mut some).unwrap();
                read.extend_from_slice(&some[..count]);
                let text = String::from_utf8_lossy(&read).into_owned();
                if let Some((head, sent)) = text.split_once("\r\n\r\n")
                    && let Ok(sent) = serde_json::from_str(sent)
                {
                    break (head.to_owned(), sent);
                }
            };
            let length = body.len();
            write!(stream, "HTTP/1.1 {status}\r\nContent-Length: {length}\r\n\r\n{body}").unwrap();
            tell.send((head, sent)).unwrap();
        });
        (site, asked)
    }

    /// A sign-in in which `browser` is given the port and what the app's address asks for.
    fn signed_in(
        site: &str,
        limit: Duration,
        browser: impl FnOnce(u16, HashMap<String, String>) + Send + 'static,
    ) -> Result<Zeroizing<String>, Fault> {
        let expected = format!("{site}/auth?");
        tauri::async_runtime::block_on(sign_in(site, limit, &page(), |url| {
            assert!(url.starts_with(&expected), "{url}");
            let asked: HashMap<_, _> =
                Url::parse(url).unwrap().query_pairs().into_owned().collect();
            let back = Url::parse(&asked["callback_url"]).unwrap();
            assert_eq!((back.host_str(), back.path()), (Some("localhost"), "/callback"));
            thread::spawn(move || browser(back.port().unwrap(), asked));
            Ok(())
        }))
    }

    #[test]
    fn the_code_the_browser_brings_is_changed_for_the_key() {
        let (site, asked) = stand_in("200 OK", json!({"key": KEY, "user_id": "u"}).to_string());
        let (tell, seen) = mpsc::channel();
        let key = signed_in(&site, PATIENCE, move |port, url| {
            // A connection a browser opens and does not use, and what is no answer to this sign-in.
            let unused = Plain::connect(("127.0.0.1", port)).unwrap();
            for other in
                ["/favicon.ico", "/callback?code=another&state=guessed", "/callback?code=x"]
            {
                assert!(get(port, other).starts_with("HTTP/1.1 404"), "{other}");
            }
            let said = get(port, &format!("/callback?code=the%2Bcode&state={}", url["state"]));
            drop(unused);
            tell.send((said, url)).unwrap();
        });
        assert_eq!(*key.unwrap(), KEY);

        let (said, url) = seen.recv().unwrap();
        assert!(said.starts_with("HTTP/1.1 200") && said.contains("It is done"), "{said}");
        assert!(said.contains("A &lt;title&gt;") && !said.contains(KEY), "{said}");
        let (head, sent) = asked.recv().unwrap();
        assert!(head.starts_with("POST /api/v1/auth/keys "), "{head}");
        assert_eq!(
            (&sent["code"], &sent["code_challenge_method"]),
            (&"the+code".into(), &"S256".into())
        );
        let verifier = sent["code_verifier"].as_str().unwrap();
        assert_eq!(URL_SAFE_NO_PAD.encode(Sha256::digest(verifier)), url["code_challenge"]);
        assert!(verifier.len() >= 43 && !url.values().any(|value| value.contains(verifier)));
    }

    /// OpenRouter gives no `state` back with a refusal, and any page and any program can ask the same.
    #[test]
    fn what_has_not_the_state_ends_nothing_and_a_refusal_is_told_in_the_browser() {
        let (site, _asked) = stand_in("200 OK", json!({"key": KEY}).to_string());
        let key = signed_in(&site, PATIENCE, |port, url| {
            for refusal in ["/callback", "/callback?error=access_denied"] {
                assert!(get(port, refusal).contains("Refused"), "{refusal}");
            }
            get(port, &format!("/callback?code=c&state={}", url["state"]));
        });
        assert_eq!(*key.unwrap(), KEY);
    }

    #[test]
    fn a_page_left_open_is_said_to_be_late() {
        let late = signed_in("http://127.0.0.1:9", Duration::from_millis(200), |_, _| {});
        assert_eq!(late.unwrap_err(), Fault::new("late", None));
    }

    #[test]
    fn a_connection_that_ends_unused_does_not_keep_the_code_from_the_app() {
        let (site, _asked) = stand_in("200 OK", json!({"key": KEY}).to_string());
        let key = signed_in(&site, Duration::from_secs(3), |port, url| {
            let connect = || Plain::connect(("127.0.0.1", port)).unwrap();
            let (unused, mut used) = (connect(), connect());
            thread::sleep(Duration::from_millis(200));
            drop(unused);
            thread::sleep(Duration::from_millis(200));
            write!(used, "GET /callback?code=c&state={} HTTP/1.1\r\n\r\n", url["state"]).unwrap();
            assert!(used.read_to_string(&mut String::new()).is_ok());
        });
        assert_eq!(*key.unwrap(), KEY);
    }

    #[test]
    fn why_openrouter_could_not_be_reached_is_said_and_its_address_is_not() {
        let closed = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
        let fault = signed_in(&format!("http://{closed}"), PATIENCE, |port, url| {
            get(port, &format!("/callback?code=the-code&state={}", url["state"]));
        });
        let Fault { code, quoted } = fault.unwrap_err();
        let quoted = quoted.unwrap();
        assert_eq!(code, "unreachable");
        assert!(quoted.contains("os error"), "{quoted}");
        assert!(!quoted.contains(&closed.to_string()), "{quoted}");
    }

    #[test]
    fn what_openrouter_answers_is_never_quoted() {
        for (status, body) in [("403 Forbidden", KEY.to_owned()), ("200 OK", format!("no {KEY}"))] {
            let (site, _asked) = stand_in(status, body);
            let fault = signed_in(&site, PATIENCE, |port, url| {
                get(port, &format!("/callback?code=c&state={}", url["state"]));
            });
            let number = status.split(' ').next().map(str::to_owned);
            assert_eq!(fault.unwrap_err(), Fault::new("no-key-made", number));
        }
    }

    #[test]
    fn a_redirect_is_not_followed() {
        let (elsewhere, asked) = stand_in("200 OK", json!({"key": KEY}).to_string());
        let status = format!("307 Temporary Redirect\r\nLocation: {elsewhere}/api/v1/auth/keys");
        let (site, _asked) = stand_in(Box::leak(status.into_boxed_str()), String::new());
        let fault = signed_in(&site, PATIENCE, |port, url| {
            get(port, &format!("/callback?code=c&state={}", url["state"]));
        });
        assert_eq!(fault.unwrap_err(), Fault::new("no-key-made", Some("307".into())));
        assert!(asked.recv_timeout(Duration::from_millis(300)).is_err());
    }
}
