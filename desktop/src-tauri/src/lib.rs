use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// The EDUCOM server. The app's own screens are bundled (desktop/app, the same app as Android) and work
/// offline; pages that aren't built into the app open from here in their own window.
const APP_HOST: &str = "educom.alfinega.com";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // System notifications (sign-in prompts, results, fees, messages, back online, updates).
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("EDUCOM")
                .inner_size(1100.0, 820.0)
                .min_inner_size(420.0, 600.0)
                // The main window only shows the bundled app. Any link to another site opens in the user's browser.
                .on_navigation(move |url| {
                    let ours = url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost");
                    if !ours && (url.scheme() == "https" || url.scheme() == "http") {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    ours
                })
                .build()?;
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_focus();
            }
            Ok(())
        })
        .on_page_load(|window, _payload| {
            // Website windows (opened by the app for web-only pages) stay on EDUCOM.
            if window.label() != "main" {
                if let Ok(url) = window.url() {
                    if url.host_str().is_some_and(|h| h != APP_HOST) {
                        let _ = window.app_handle().opener().open_url(url.as_str(), None::<&str>);
                    }
                }
            }
        })
        // Closing the main window quits EDUCOM, even while a hidden website window is saving pages for offline use.
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::Destroyed = event {
                    window.app_handle().exit(0);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running EDUCOM desktop");
}
