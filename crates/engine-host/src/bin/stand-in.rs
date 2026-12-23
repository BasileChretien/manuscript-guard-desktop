//! An engine of the tests' own, which does what its first argument says. The app never ships it.

use std::env;
use std::fs::OpenOptions;
use std::io::{self, BufReader, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::path::Path;
use std::process::{Command, ExitCode, Stdio};
use std::thread::sleep;
use std::time::{Duration, Instant};

use engine_host::{FrameError, read_frame, write_frame};

fn main() -> ExitCode {
    let given: Vec<String> = env::args().skip(1).collect();
    match act(&given) {
        Ok(code) => code,
        Err(error) => {
            eprintln!("stand-in: {error}");
            ExitCode::from(101)
        }
    }
}

fn act(given: &[String]) -> Result<ExitCode, FrameError> {
    let what = given.first().map_or("", String::as_str);
    let rest = given.get(1).map_or("", String::as_str);
    match what {
        // Says each message back, until its input ends.
        "echo" => {
            eprintln!("ready");
            echo(None)
        }
        // As `echo`, once it has started a program that outlives it.
        "with-child" => {
            start_child(rest)?;
            echo(None)
        }
        // As `with-child`, and stops by itself with 3 at the first message.
        "crash" => {
            start_child(rest)?;
            echo(Some(3))
        }
        // Does not notice that its input has ended.
        "deaf" => {
            let _ = echo(None)?;
            sleep(Duration::from_secs(60));
            Ok(ExitCode::SUCCESS)
        }
        // Reads nothing, as an engine that is busy starting.
        "busy" => {
            sleep(Duration::from_secs(60));
            Ok(ExitCode::SUCCESS)
        }
        // Prints what is no message where only messages go.
        "chatter" => {
            println!("Hello from a library that prints");
            io::stdout().flush()?;
            sleep(Duration::from_secs(60));
            Ok(ExitCode::SUCCESS)
        }
        // Says what a variable of its environment holds.
        "says" => {
            let value = env::var(rest).unwrap_or_else(|_| "not set".to_owned());
            write_frame(&mut io::stdout(), &value)?;
            echo(None)
        }
        // The program that outlives it: holds a file open, alone, until `<file>.stop` is there.
        "hold" => {
            let _held = OpenOptions::new()
                .create(true)
                .truncate(true)
                .write(true)
                .share_mode(0)
                .open(rest)?;
            let stop = format!("{rest}.stop");
            let until = Instant::now() + Duration::from_secs(60);
            while Instant::now() < until && !Path::new(&stop).exists() {
                sleep(Duration::from_millis(20));
            }
            Ok(ExitCode::SUCCESS)
        }
        _ => Ok(ExitCode::from(100)),
    }
}

fn echo(crash: Option<u8>) -> Result<ExitCode, FrameError> {
    let mut from = BufReader::new(io::stdin());
    while let Some(message) = read_frame(&mut from)? {
        if let Some(code) = crash {
            return Ok(ExitCode::from(code));
        }
        write_frame(&mut io::stdout(), &message)?;
    }
    Ok(ExitCode::SUCCESS)
}

fn start_child(file: &str) -> io::Result<()> {
    Command::new(env::current_exe()?)
        .args(["hold", file])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    while !Path::new(file).exists() {
        sleep(Duration::from_millis(10));
    }
    Ok(())
}
