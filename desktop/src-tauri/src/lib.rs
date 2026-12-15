use tauri::{
    webview::{PermissionKind, PermissionResponse, WebviewBuilder}, window::WindowBuilder, AppHandle, LogicalPosition, LogicalSize, Manager, Url, WebviewUrl,
};
use tauri_plugin_opener::OpenerExt;

/// The EDUCOM server. The app's own screens are bundled (desktop/app, the same app as Android) and work
/// offline; pages that aren't built into the app come from here and show inside the main window.
const APP_HOST: &str = "educom.alfinega.com";
/// The main window, the bundled app's webview in it, and the webview that shows EDUCOM pages beside the menu.
const MAIN: &str = "main";
const APP: &str = "app";
const PAGE: &str = "page";

fn ours(url: &Url) -> bool {
    url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost")
}

/// Shows an EDUCOM page inside the main window, in the area the app measured (logical pixels).
/// Reuses one webview, so opening another feature replaces the page instead of opening a window.
#[tauri::command]
async fn show_page(app: AppHandle, url: String, x: f64, y: f64, width: f64, height: f64) -> Result<(), String> {
    let url = Url::parse(&url).map_err(|e| e.to_string())?;
    if url.host_str() != Some(APP_HOST) {
        return Err("Only EDUCOM pages can open here.".into());
    }
    if let Some(page) = app.get_webview(PAGE) {
        page.navigate(url).map_err(|e| e.to_string())?;
        page.set_position(LogicalPosition::new(x, y)).map_err(|e| e.to_string())?;
        page.set_size(LogicalSize::new(width, height)).map_err(|e| e.to_string())?;
        page.show().map_err(|e| e.to_string())?;
        return Ok(());
    }
    let window = app.get_window(MAIN).ok_or("The main window is closed.")?;
    let handle = app.clone();
    let builder = WebviewBuilder::new(PAGE, WebviewUrl::External(url)).on_navigation(move |u| {
        // Stay on EDUCOM; any other site opens in the user's browser.
        if u.host_str() == Some(APP_HOST) || u.scheme() == "about" || u.scheme() == "data" || u.scheme() == "blob" {
            return true;
        }
        let _ = handle.opener().open_url(u.as_str(), None::<&str>);
        false
    })
    // Live lessons: EDUCOM pages may use the camera, microphone and screen sharing (the system still asks the
    // person the first time). Other sites never get them.
    .on_permission_request(|webview, kind| {
        let ours = webview.url().is_ok_and(|u| u.host_str() == Some(APP_HOST));
        match kind {
            PermissionKind::Camera | PermissionKind::Microphone | PermissionKind::DisplayCapture if ours => PermissionResponse::Allow,
            PermissionKind::Camera | PermissionKind::Microphone | PermissionKind::DisplayCapture => PermissionResponse::Deny,
            _ => PermissionResponse::Default,
        }
    });
    let page = window
        .add_child(builder, LogicalPosition::new(x, y), LogicalSize::new(width, height))
        .map_err(|e| e.to_string())?;
    enable_media(&page);
    Ok(())
}

/// Linux: WebKitGTK ships with camera, microphone and WebRTC switched off, so live lessons had no video or sound.
#[cfg(target_os = "linux")]
fn enable_media(page: &tauri::Webview) {
    let _ = page.with_webview(|w| {
        use webkit2gtk::{SettingsExt, WebViewExt};
        if let Some(s) = w.inner().settings() {
            s.set_enable_media_stream(true);
            s.set_enable_mediasource(true);
            s.set_enable_webrtc(true);
        }
    });
}
#[cfg(not(target_os = "linux"))]
fn enable_media(_page: &tauri::Webview) {}

/// Moves the page when the window or the menu changes size, and shows it again after it was hidden.
#[tauri::command]
async fn place_page(app: AppHandle, x: f64, y: f64, width: f64, height: f64) -> Result<(), String> {
    if let Some(page) = app.get_webview(PAGE) {
        page.set_position(LogicalPosition::new(x, y)).map_err(|e| e.to_string())?;
        page.set_size(LogicalSize::new(width, height)).map_err(|e| e.to_string())?;
        page.show().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Hides the page when the person goes back to one of the app's own screens.
#[tauri::command]
async fn hide_page(app: AppHandle) -> Result<(), String> {
    if let Some(page) = app.get_webview(PAGE) {
        page.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // System notifications (sign-in prompts, results, fees, messages, back online, updates).
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![show_page, place_page, hide_page])
        .setup(|app| {
            let handle = app.handle().clone();
            let window = WindowBuilder::new(app, MAIN)
                .title("EDUCOM")
                .inner_size(1100.0, 820.0)
                .min_inner_size(420.0, 600.0)
                .build()?;
            let size = window.inner_size()?.to_logical::<f64>(window.scale_factor()?);
            // The bundled app fills the window. Any link to another site opens in the user's browser.
            let app_view = WebviewBuilder::new(APP, WebviewUrl::App("index.html".into()))
                .auto_resize()
                .on_navigation(move |url| {
                    let ok = ours(url);
                    if !ok && (url.scheme() == "https" || url.scheme() == "http") {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    ok
                });
            window.add_child(app_view, LogicalPosition::new(0.0, 0.0), size)?;
            let _ = window.set_focus();
            Ok(())
        })
        .on_page_load(|webview, _payload| {
            // Website windows and the page view stay on EDUCOM.
            if webview.label() != APP {
                if let Ok(url) = webview.url() {
                    if !ours(&url) && url.host_str().is_some_and(|h| h != APP_HOST) {
                        let _ = webview.app_handle().opener().open_url(url.as_str(), None::<&str>);
                    }
                }
            }
        })
        // Closing the main window quits EDUCOM, even while a hidden website window is saving pages for offline use.
        .on_window_event(|window, event| {
            if window.label() == MAIN {
                if let tauri::WindowEvent::Destroyed = event {
                    window.app_handle().exit(0);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running EDUCOM desktop");
}
