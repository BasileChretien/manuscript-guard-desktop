//! The engine as a process: started, spoken to in frames, and ended with everything it started.
//!
//! Nothing here reads what a message says. A message is bytes between a `Content-Length` header
//! and its length, passed from the window to the engine and back.

#[cfg(not(windows))]
compile_error!("release 0.1 runs on Windows only");

mod frames;
mod process;

pub use frames::{FrameError, MAX_FRAME, read_frame, write_frame};
pub use process::{Ended, Engine, EngineError, Event, Launch};
