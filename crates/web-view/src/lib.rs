//! Windows' web view, which draws the app's window, made so that no report of its crashes goes to
//! Microsoft. By default one does, where Windows' own settings allow it, and such a report holds a part of
//! what was in memory. Eight were looked into: each had the person's name in Windows, and none the words
//! that were typed, which nobody promises of the next one.
//!
//! Tauri makes the web view as wry does, and wry has no switch for this. So the app makes it here and gives
//! it to Tauri. What wry asks for is asked for here too: the same language, and the same flags.

#[cfg(not(windows))]
compile_error!("release 0.1 runs on Windows only");

use std::path::Path;
use std::sync::mpsc;

use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_BROWSING_DATA_KINDS_GENERAL_AUTOFILL, CreateCoreWebView2EnvironmentWithOptions,
    ICoreWebView2_13, ICoreWebView2Controller, ICoreWebView2EnvironmentOptions,
    ICoreWebView2Profile2,
};
use webview2_com::{
    ClearBrowsingDataCompletedHandler, CoreWebView2EnvironmentOptions,
    CreateCoreWebView2EnvironmentCompletedHandler,
};
use windows::Win32::Foundation::{E_POINTER, E_UNEXPECTED};
use windows::Win32::Globalization::{
    GetUserDefaultUILanguage, LCIDToLocaleName, LOCALE_ALLOW_NEUTRAL_NAMES,
};
use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx};
use windows::Win32::System::SystemServices::LOCALE_NAME_MAX_LENGTH;
use windows::core::{HSTRING, Interface, PCWSTR};

pub use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Environment;

/// wry's own, as Tauri has it make them. The last feature is SmartScreen, which would send Microsoft the
/// addresses the window opens.
const FLAGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
                     --autoplay-policy=no-user-gesture-required";

#[derive(Debug, thiserror::Error)]
#[error("Windows' web view could not be made: {0}")]
pub struct Fault(String);

impl From<windows::core::Error> for Fault {
    fn from(error: windows::core::Error) -> Self {
        Self(error.to_string())
    }
}

impl From<webview2_com::Error> for Fault {
    fn from(error: webview2_com::Error) -> Self {
        Self(format!("{error:?}"))
    }
}

/// What a web view of the app is made from. It keeps what is its own in `folder`. To be called on the
/// thread of the windows, and it answers their messages while it waits.
#[allow(unsafe_code)]
pub fn environment(folder: &Path) -> Result<ICoreWebView2Environment, Fault> {
    let (tell, told) = mpsc::channel();
    let made = CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(
        move |outcome, environment| {
            let made = outcome.and_then(|()| environment.ok_or_else(|| E_POINTER.into()));
            tell.send(made).map_err(|_| E_UNEXPECTED.into())
        },
    ));
    let options = ICoreWebView2EnvironmentOptions::from(options());
    // SAFETY: each pointer is null, where Windows' page allows it, or of a value that lives until the
    // call returns; the options and the handler are counted by reference, and Windows takes its own.
    unsafe {
        // The first web view is made before the window, so nothing else has made this thread ready yet.
        // Where something has, Windows says so, which is no fault.
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        CreateCoreWebView2EnvironmentWithOptions(
            PCWSTR::null(),
            &HSTRING::from(folder),
            &options,
            &made,
        )?;
    }
    Ok(webview2_com::wait_with_pump(told)??)
}

/// Has the web view remove what was typed in a form and kept, to be offered again. It answers before that
/// is done. To be called on the thread of the windows.
#[allow(unsafe_code)]
pub fn forget_typed(controller: &ICoreWebView2Controller) -> Result<(), Fault> {
    let done = ClearBrowsingDataCompletedHandler::create(Box::new(|outcome| outcome));
    // SAFETY: each is asked of the one before it, which is counted by reference, and so is the handler.
    unsafe {
        let profile = controller.CoreWebView2()?.cast::<ICoreWebView2_13>()?.Profile()?;
        let typed = COREWEBVIEW2_BROWSING_DATA_KINDS_GENERAL_AUTOFILL;
        profile.cast::<ICoreWebView2Profile2>()?.ClearBrowsingData(typed, &done)?;
    }
    Ok(())
}

#[allow(unsafe_code)]
fn options() -> CoreWebView2EnvironmentOptions {
    let options = CoreWebView2EnvironmentOptions::default();
    // SAFETY: each writes into a cell of `options`, which nothing else has yet.
    unsafe {
        options.set_additional_browser_arguments(FLAGS.into());
        options.set_language(language());
        // Windows then keeps the report of a crash in the web view's own folder, and sends it nowhere.
        options.set_is_custom_crash_reporting_enabled(true);
    }
    options
}

/// The language the person's Windows speaks, such as "fr-FR".
#[allow(unsafe_code)]
fn language() -> String {
    let mut name = [0; LOCALE_NAME_MAX_LENGTH as usize];
    // SAFETY: Windows is given the length of `name` with it, and answers with how much of it was written.
    let length = unsafe {
        LCIDToLocaleName(
            u32::from(GetUserDefaultUILanguage()),
            Some(&mut name),
            LOCALE_ALLOW_NEUTRAL_NAMES,
        )
    };
    let written = usize::try_from(length).unwrap_or(0).saturating_sub(1);
    String::from_utf16_lossy(&name[..written])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[allow(unsafe_code)]
    fn no_report_of_a_crash_is_sent_and_no_address_is_looked_up() {
        let options = options();
        // SAFETY: nothing writes to `options` any more.
        unsafe {
            assert!(options.is_custom_crash_reporting_enabled());
            let flags = options.additional_browser_arguments();
            assert!(flags.contains("msSmartScreenProtection"), "{flags}");
        }
    }

    #[test]
    fn the_language_is_the_one_of_windows() {
        let language = language();
        assert!(language.len() >= 2, "{language:?}");
        assert!(!language.contains('\0'), "{language:?}");
    }
}
