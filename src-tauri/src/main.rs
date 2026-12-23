//! The shell: a window, and the engine it starts and passes messages to. It holds no rule of the
//! engine's and reads none of its messages.

// No console window beside the app's own, in a build made for a person.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod engine;

use tauri::RunEvent;

fn main() -> tauri::Result<()> {
    let app = tauri::Builder::default()
        .manage(engine::Running::default())
        .invoke_handler(tauri::generate_handler![engine::engine_start, engine::engine_send])
        .build(tauri::generate_context!())?;
    app.run(|app, event| {
        if matches!(event, RunEvent::Exit) {
            engine::finish(app);
        }
    });
    Ok(())
}
