//! Where an engine sits: one at a time, and nobody else's.

use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use crate::process::{Engine, EngineError, Event, Launch, held};

/// A place for one engine. The app has one for each engine it runs at the same time, and what
/// happens in one changes nothing in another.
#[derive(Default)]
pub struct Seat(Mutex<Option<Engine>>);

impl Seat {
    fn held(&self) -> MutexGuard<'_, Option<Engine>> {
        held(&self.0)
    }

    /// Starts an engine here. The one before it is ended first, with everything it started: two would
    /// not know of each other's jobs, and could work in the same folder.
    pub fn start(
        &self,
        launch: &Launch,
        on: impl Fn(Event) + Send + Sync + 'static,
    ) -> Result<(), EngineError> {
        let mut held = self.held();
        if let Some(before) = held.take() {
            before.end();
        }
        *held = Some(Engine::start(launch, on)?);
        Ok(())
    }

    pub fn send(&self, message: impl Into<String>) -> Result<(), EngineError> {
        match self.held().as_ref() {
            Some(engine) => engine.send(message),
            None => Err(EngineError::Gone),
        }
    }

    /// The ordinary end of the engine, where one runs. The lock is kept until it has ended, so that
    /// none starts here before.
    pub fn finish(&self, grace: Duration) {
        let mut held = self.held();
        if let Some(engine) = held.take() {
            engine.finish(grace);
        }
    }

    /// Ends the engine at once with everything it started, where one runs. The lock is kept as in
    /// `finish`.
    pub fn end(&self) {
        let mut held = self.held();
        if let Some(engine) = held.take() {
            engine.end();
        }
    }
}
