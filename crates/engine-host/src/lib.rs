//! The engine as a process: started, spoken to in frames, and ended with everything it started.
//!
//! Nothing here reads what a message says. A message is the text that a
//! `Content-Length` header announces, passed from the window to the engine and back.

#[cfg(not(windows))]
compile_error!("release 0.1 runs on Windows only");

mod fault;
mod frames;
mod process;
mod seat;

pub use fault::Fault;
pub use frames::{FrameError, MAX_FRAME, read_frame, write_frame};
pub use process::{Ended, Engine, EngineError, Event, Launch};
pub use seat::Seat;
