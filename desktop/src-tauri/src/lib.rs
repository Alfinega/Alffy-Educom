use tauri::{webview::PageLoadEvent, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// The live EDUCOM web app. The desktop app is a native window around it, so it is always up to date.
const APP_URL: &str = "https://educom.alfinega.com";
const APP_HOST: &str = "educom.alfinega.com";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(APP_URL.parse().unwrap()))
                .title("EDUCOM")
                .inner_size(1280.0, 820.0)
                .min_inner_size(900.0, 600.0)
                // Links that leave EDUCOM open in the user's own browser instead of inside the app.
                .on_navigation(move |url| {
                    let ours = url.host_str() == Some(APP_HOST) || url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost");
                    if !ours {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    ours
                })
                .on_page_load(|window, payload| {
                    // When the site can't be reached the webview shows an error page; swap in our offline screen.
                    if payload.event() == PageLoadEvent::Finished && payload.url().scheme() == "chrome-error" {
                        let _ = window.navigate("tauri://localhost/index.html".parse().unwrap());
                    }
                })
                .build()?;
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_focus();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running EDUCOM desktop");
}
