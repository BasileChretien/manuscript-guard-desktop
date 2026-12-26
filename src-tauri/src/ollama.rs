//! Ollama, where the person has it on this computer: whether it answers and which models it has.
//! Nothing is asked of any other computer.

use std::time::Duration;

use engine_host::Fault;
use reqwest::redirect::Policy;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

/// Where Ollama listens, and where the engine asks it.
const ADDRESS: &str = "http://localhost:11434";
const PATIENCE: Duration = Duration::from_secs(5);
/// The most of an answer that is read. Any program can stand where Ollama does.
const MOST: usize = 1024 * 1024;

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Found {
    version: String,
    /// None where it did not say.
    models: Option<Vec<Model>>,
}

#[derive(Debug, PartialEq, Eq, Deserialize, Serialize)]
pub struct Model {
    name: String,
    /// Where it runs, for a model Ollama passes on to its own servers. None runs here.
    #[serde(alias = "remote_host")]
    elsewhere: Option<String>,
}

/// None where Ollama does not answer: it is not installed, or not started.
#[tauri::command]
pub async fn ollama_find() -> Result<Option<Found>, Fault> {
    find(ADDRESS).await.map_err(|why| Fault::new("no-look", Some(why.without_url().to_string())))
}

async fn find(address: &str) -> Result<Option<Found>, reqwest::Error> {
    #[derive(Deserialize)]
    struct Version {
        version: String,
    }
    #[derive(Deserialize)]
    struct Models {
        models: Vec<Model>,
    }
    // Through no proxy, which would be asked for a page of its own computer.
    let client =
        reqwest::Client::builder().no_proxy().redirect(Policy::none()).timeout(PATIENCE).build()?;
    let Some(Version { version }) = asked(&client, &format!("{address}/api/version")).await else {
        return Ok(None);
    };
    let models = asked::<Models>(&client, &format!("{address}/api/tags")).await;
    Ok(Some(Found { version, models: models.map(|found| found.models) }))
}

/// What is at `url`, or none where nothing answers, or another program does.
async fn asked<T: DeserializeOwned>(client: &reqwest::Client, url: &str) -> Option<T> {
    let mut answer = client.get(url).send().await.ok()?.error_for_status().ok()?;
    let mut read = Vec::new();
    while let Some(more) = answer.chunk().await.ok()? {
        read.extend_from_slice(&more);
        if read.len() > MOST {
            return None;
        }
    }
    serde_json::from_slice(&read).ok()
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    use std::thread;

    use super::*;

    /// A program on this computer that answers each path as `says` does.
    fn stand_in(says: impl Fn(&str) -> (&'static str, &'static str) + Send + 'static) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut lines = BufReader::new(stream.try_clone().unwrap()).lines();
                let first = lines.next().unwrap().unwrap();
                while lines.next().is_some_and(|line| line.is_ok_and(|line| !line.is_empty())) {}
                let (status, body) = says(first.split(' ').nth(1).unwrap());
                let length = body.len();
                write!(stream, "HTTP/1.1 {status}\r\nContent-Length: {length}\r\n")
                    .and_then(|()| write!(stream, "Connection: close\r\n\r\n{body}"))
                    // The app can have heard enough.
                    .ok();
            }
        });
        address
    }

    fn found(address: &str) -> Option<Found> {
        tauri::async_runtime::block_on(find(address)).unwrap()
    }

    #[test]
    fn its_models_are_named_and_those_that_run_elsewhere_are_told_apart() {
        let address = stand_in(|path| match path {
            "/api/version" => ("200 OK", r#"{"version": "0.40.1"}"#),
            "/api/tags" => (
                "200 OK",
                r#"{"models": [{"name": "a:8b", "model": "a:8b", "size": 5, "details": {}},
                    {"name": "b:cloud", "remote_model": "b", "remote_host": "https://ollama.com"}]}"#,
            ),
            _ => ("404 Not Found", ""),
        });
        let models = vec![
            Model { name: "a:8b".into(), elsewhere: None },
            Model { name: "b:cloud".into(), elsewhere: Some("https://ollama.com".into()) },
        ];
        let expected = Found { version: "0.40.1".into(), models: Some(models) };
        let told = serde_json::to_string(&expected).unwrap();
        assert!(told.contains(r#"{"name":"b:cloud","elsewhere":"https://ollama.com"}"#), "{told}");
        assert_eq!(found(&address), Some(expected));
    }

    #[test]
    fn where_it_is_not_or_another_program_answers_it_is_not_found() {
        let closed = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
        assert_eq!(found(&format!("http://{closed}")), None);
        assert_eq!(found(&stand_in(|_| ("200 OK", "<html>Another program</html>"))), None);
        assert_eq!(
            found(&stand_in(|_| ("500 Internal Server Error", r#"{"version": "1"}"#))),
            None
        );
    }

    #[test]
    fn an_ollama_that_will_not_list_its_models_is_not_said_to_have_none() {
        let address = stand_in(|path| match path {
            "/api/version" => ("200 OK", r#"{"version": "0.1.0"}"#),
            _ => ("404 Not Found", ""),
        });
        assert_eq!(found(&address), Some(Found { version: "0.1.0".into(), models: None }));
    }

    #[test]
    fn an_answer_without_end_is_not_read_to_its_end() {
        let long = format!("{}{}", " ".repeat(MOST), r#"{"version": "1"}"#);
        let long: &'static str = Box::leak(long.into_boxed_str());
        assert_eq!(found(&stand_in(move |_| ("200 OK", long))), None);
    }
}
