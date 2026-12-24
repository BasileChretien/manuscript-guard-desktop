//! The shell: a window, and the engine it starts and passes messages to. It holds no rule of the
//! engine's and reads none of its messages.

// No console window beside the app's own, in a build made for a person.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod audit_files;
mod engine;
mod keys;
mod watch;

use tauri::{Manager, RunEvent};

fn main() -> tauri::Result<()> {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(engine::Running::default())
        .manage(keys::Keys::default())
        .manage(audit_files::AuditFiles::default())
        .manage(watch::Watched::default())
        .invoke_handler(tauri::generate_handler![
            engine::engine_start,
            engine::engine_send,
            engine::engine_stop,
            keys::engine_run_with_keys,
            keys::key_keep,
            keys::keys_held,
            keys::key_forget,
            audit_files::audit_files_new,
            audit_files::audit_file_save,
            watch::project_watch,
            watch::project_leave
        ])
        .build(tauri::generate_context!())?;
    // Beside the window, which does not wait for it.
    std::thread::spawn(audit_files::tidy);
    app.run(|app, event| {
        if matches!(event, RunEvent::Exit) {
            // The engine first: it may be writing one of them.
            app.state::<engine::Running>().finish();
            app.state::<audit_files::AuditFiles>().finish();
        }
    });
    Ok(())
}
