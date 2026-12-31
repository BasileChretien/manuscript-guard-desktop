//! The app's window. It is described in `tauri.conf.json`, and opened here and not by Tauri: the web view
//! that draws it is then one that sends Microsoft no report of a crash (`crates/web-view`).

use tauri::{App, Manager, WebviewWindowBuilder};

/// Opens each window of the configuration. What the configuration can say of the web view itself, such as
/// more flags, a proxy or another folder, is not heard: `web_view::environment` decides it.
pub fn open(app: &App) -> Result<(), Box<dyn std::error::Error>> {
    // Where Tauri would have it, so that what the window kept before is still there.
    let folder = app.path().app_local_data_dir()?;
    std::fs::create_dir_all(&folder)?;
    let environment = web_view::environment(&folder)?;
    for window in &app.config().app.windows {
        WebviewWindowBuilder::from_config(app, window)?
            .with_environment(environment.clone())
            .build()?;
    }
    Ok(())
}
