//! What went wrong between the app and its engine, as the window is told it.

use serde::Serialize;

use crate::{EngineError, FrameError};

/// A code, for which the app's catalogue has the words, and what those words quote: a line the
/// engine wrote, or what Windows said.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Fault {
    pub code: &'static str,
    pub quoted: Option<String>,
}

impl Fault {
    #[must_use]
    pub fn new(code: &'static str, quoted: Option<String>) -> Self {
        Self { code, quoted }
    }
}

impl From<&FrameError> for Fault {
    fn from(error: &FrameError) -> Self {
        match error {
            FrameError::Io(why) => Self::new("pipe", Some(why.to_string())),
            FrameError::NotAHeader(line) => Self::new("not-a-header", Some(line.clone())),
            FrameError::NoLength => Self::new("no-length", None),
            FrameError::TooLong(length) => Self::new("too-long", Some(length.to_string())),
            FrameError::CutShort => Self::new("cut-short", None),
            FrameError::NotText(_) => Self::new("not-text", None),
        }
    }
}

impl From<&EngineError> for Fault {
    fn from(error: &EngineError) -> Self {
        match error {
            EngineError::Start { program, why } => {
                Self::new("not-started", Some(format!("{}: {why}", program.display())))
            }
            EngineError::Job(why) => Self::new("no-job", Some(why.to_string())),
            EngineError::Pipes => Self::new("no-pipes", None),
            EngineError::Gone => Self::new("gone", None),
        }
    }
}
