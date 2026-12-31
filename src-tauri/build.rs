use std::error::Error;

fn main() -> Result<(), Box<dyn Error>> {
    // Once a command is declared here, no page can call it unless a file of `capabilities/` says so.
    let own = tauri_build::AppManifest::new().commands(&[
        "engine_start",
        "engine_send",
        "engine_stop",
        "language_page",
        "language_start",
        "language_send",
        "language_stop",
        "engine_run_with_keys",
        "key_keep",
        "keys_held",
        "key_forget",
        "ollama_find",
        "openrouter_sign_in",
        "openrouter_stop",
        "audit_files_new",
        "audit_file_save",
        "project_watch",
        "project_leave",
        "projects_recent",
        "projects_keep",
        "unsaved_held",
        "unsaved_keep",
        "unsaved_drop",
        "letter_held",
        "letter_keep",
        "letter_drop",
        "answers_held",
        "answers_keep",
        "answers_drop",
        "panel_answers_held",
        "panel_answers_keep",
        "panel_answers_drop",
        "aside_held",
        "aside_keep",
        "aside_drop",
        "drops_tell",
        "closing_tell",
        "closing_done",
        "document_open",
        "document_show",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(own))?;
    Ok(())
}
