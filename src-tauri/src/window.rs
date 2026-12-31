//! The app's window. It is described in `tauri.conf.json`, and opened here and not by Tauri: the web view
//! that draws it is then one that sends Microsoft no report of a crash (`crates/web-view`). Nor does it
//! keep what is typed in a form, as a browser does to offer it again: it can be the name of a paper that
//! somebody else wrote, and it would stay when that is deleted.

use tauri::{App, Manager, WebviewWindowBuilder};

/// Opens each window of the configuration. What the configuration can say of the web view itself, such as
/// more flags, a proxy or another folder, is not heard: `web_view::environment` decides it.
pub fn open(app: &App) -> Result<(), Box<dyn std::error::Error>> {
    // Where Tauri would have it, so that what the window kept before is still there.
    let folder = app.path().app_local_data_dir()?;
    std::fs::create_dir_all(&folder)?;
    let environment = web_view::environment(&folder)?;
    for window in &app.config().app.windows {
        let window = WebviewWindowBuilder::from_config(app, window)?
            .with_environment(environment.clone())
            .general_autofill_enabled(false)
            .build()?;
        // An earlier version kept it. Where that cannot be removed now, the next start tries again.
        window.with_webview(|view| {
            if let Err(fault) = web_view::forget_typed(&view.controller()) {
                eprintln!("what was typed before could not be removed: {fault}");
            }
        })?;
    }
    Ok(())
}
