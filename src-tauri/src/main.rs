//! The shell: a window, and the engine it starts in two processes and passes messages to. It holds no
//! rule of the engine's and reads none of its messages.

// No console window beside the app's own, in a build made for a person.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod aside;
mod audit_files;
mod closing;
mod documents;
mod dropped;
mod engine;
mod keys;
mod language;
mod letters;
mod ollama;
mod openrouter;
mod pictures;
mod settings;
mod theirs;
mod unsaved;
mod watch;
mod window;

use tauri::{Manager, RunEvent};

fn main() -> tauri::Result<()> {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(engine::Running::default())
        .manage(language::Language::default())
        .manage(keys::Keys::default())
        .manage(openrouter::Waiting::default())
        .manage(audit_files::AuditFiles::default())
        .manage(watch::Watched::default())
        .manage(settings::Settings::default())
        .manage(unsaved::Unsaved::default())
        .manage(dropped::Drops::new())
        .manage(<closing::Closing>::default())
        .on_window_event(dropped::hear)
        .on_window_event(closing::hear)
        .on_page_load(language::leave)
        .invoke_handler(tauri::generate_handler![
            engine::engine_start,
            engine::engine_send,
            engine::engine_stop,
            language::language_page,
            language::language_start,
            language::language_send,
            language::language_stop,
            keys::engine_run_with_keys,
            keys::key_keep,
            keys::keys_held,
            keys::key_forget,
            ollama::ollama_find,
            openrouter::openrouter_sign_in,
            openrouter::openrouter_stop,
            audit_files::audit_files_new,
            audit_files::audit_files_note,
            audit_files::audit_files_ours,
            audit_files::audit_files_drop,
            audit_files::audit_file_save,
            watch::project_watch,
            watch::project_leave,
            settings::projects_recent,
            settings::projects_keep,
            settings::theirs_recent,
            settings::theirs_keep,
            theirs::theirs_marked,
            theirs::theirs_copied,
            letters::letter_held,
            letters::letter_keep,
            letters::letter_drop,
            letters::letter_older_drop,
            letters::answers_held,
            letters::answers_keep,
            letters::answers_older_drop,
            letters::answers_drop,
            letters::panel_answers_held,
            letters::panel_answers_keep,
            letters::panel_answers_older_drop,
            letters::panel_answers_drop,
            letters::panel_readings_held,
            letters::panel_readings_keep,
            letters::panel_readings_older_drop,
            letters::panel_readings_drop,
            letters::figure_readings_held,
            letters::figure_readings_keep,
            letters::figure_readings_older_drop,
            letters::figure_readings_drop,
            unsaved::unsaved_held,
            unsaved::unsaved_keep,
            unsaved::unsaved_drop,
            aside::aside_held,
            aside::aside_keep,
            aside::aside_drop,
            dropped::drops_tell,
            closing::closing_tell,
            closing::closing_done,
            documents::document_open,
            documents::document_show,
            pictures::picture_read
        ])
        .setup(|app| window::open(app))
        .build(tauri::generate_context!())?;
    // Beside the window, which does not wait for it.
    std::thread::spawn(audit_files::tidy);
    app.run(|app, event| {
        if matches!(event, RunEvent::Exit) {
            app.state::<language::Language>().end();
            // The engine before the files: it may be writing one of them.
            app.state::<engine::Running>().finish();
            app.state::<audit_files::AuditFiles>().finish();
        }
    });
    Ok(())
}
