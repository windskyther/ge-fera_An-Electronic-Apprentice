use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    window::Color,
    AppHandle, Emitter, LogicalPosition, Manager, PhysicalPosition, PhysicalSize, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct WindowRect {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
struct WindowStateFile {
    main: Option<WindowRect>,
    mini: Option<WindowRect>,
    zoom_mode: Option<String>,
    zoom_factor: Option<f64>,
}

#[derive(Debug, Clone)]
struct ZoomConfig {
    mode: String,
    manual_factor: f64,
    last_applied_pct: u32,
}

impl Default for ZoomConfig {
    fn default() -> Self {
        Self {
            mode: "auto".to_string(),
            manual_factor: 1.0,
            last_applied_pct: 100,
        }
    }
}

fn clamp_zoom(factor: f64) -> f64 {
    if !factor.is_finite() {
        return 1.0;
    }
    (factor.clamp(0.80, 1.75) * 20.0).round() / 20.0
}

fn save_zoom_pref(app: &AppHandle, mode: &str, factor: f64) {
    let Some(path) = window_state_path(app) else {
        return;
    };
    let mut state = load_window_state(app);
    state.zoom_mode = Some(mode.to_string());
    state.zoom_factor = Some(clamp_zoom(factor));
    if let Ok(json) = serde_json::to_string_pretty(&state) {
        let _ = fs::write(path, json);
    }
}

fn compute_auto_zoom(window: &WebviewWindow) -> f64 {
    let Ok(size) = window.inner_size() else {
        return 1.0;
    };
    if size.width < 200 || size.height < 200 {
        return 1.0;
    }
    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
    let logical_w = size.width as f64 / scale;
    let logical_h = size.height as f64 / scale;
    const BASE_W: f64 = 1180.0;
    const BASE_H: f64 = 780.0;
    let ratio = ((logical_w / BASE_W) * (logical_h / BASE_H)).sqrt();
    if ratio <= 1.03 {
        1.0
    } else {
        clamp_zoom((1.0 + (ratio - 1.0) * 0.7).min(1.50))
    }
}

fn apply_main_zoom(app: &AppHandle, force: bool) -> f64 {
    let Some(main_win) = app.get_webview_window("main") else {
        return 1.0;
    };
    let zoom_state = app.state::<Mutex<ZoomConfig>>();
    if main_win.is_minimized().unwrap_or(false) {
        return zoom_state
            .lock()
            .map(|cfg| cfg.last_applied_pct as f64 / 100.0)
            .unwrap_or(1.0);
    }

    let (target_factor, should_apply) = {
        let Ok(mut cfg) = zoom_state.lock() else {
            return 1.0;
        };
        let target = if cfg.mode == "manual" {
            clamp_zoom(cfg.manual_factor)
        } else {
            compute_auto_zoom(&main_win)
        };
        let pct = (target * 100.0).round() as u32;
        if force || pct != cfg.last_applied_pct {
            cfg.last_applied_pct = pct;
            (target, true)
        } else {
            (target, false)
        }
    };

    if should_apply {
        let _ = main_win.set_zoom(target_factor);
        let _ = app.emit("ea-desktop-zoom-changed", target_factor);
    }
    target_factor
}

fn window_state_path(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?;
    let _ = fs::create_dir_all(&dir);
    Some(dir.join("window_state.json"))
}

fn load_window_state(app: &AppHandle) -> WindowStateFile {
    let Some(path) = window_state_path(app) else {
        return WindowStateFile::default();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<WindowStateFile>(&raw).ok())
        .unwrap_or_default()
}

fn save_window_rect(app: &AppHandle, label: &str, rect: WindowRect) {
    if rect.x <= -10000 || rect.y <= -10000 || rect.width < 200 || rect.height < 200 {
        return;
    }
    let Some(path) = window_state_path(app) else {
        return;
    };
    let mut state = load_window_state(app);
    match label {
        "main" => state.main = Some(rect),
        "mini" => state.mini = Some(rect),
        _ => return,
    }
    if let Ok(json) = serde_json::to_string_pretty(&state) {
        let _ = fs::write(path, json);
    }
}

fn is_rect_on_any_monitor(window: &WebviewWindow, rect: &WindowRect) -> bool {
    let Ok(monitors) = window.available_monitors() else {
        return false;
    };
    if monitors.is_empty() {
        return false;
    }
    let probe_x = rect.x + 40;
    let probe_y = rect.y + 24;
    monitors.iter().any(|m| {
        let pos = m.position();
        let size = m.size();
        probe_x >= pos.x
            && probe_x < pos.x + size.width as i32
            && probe_y >= pos.y
            && probe_y < pos.y + size.height as i32
    })
}

fn capture_and_save_geometry(window: &WebviewWindow) {
    if window.is_minimized().unwrap_or(false) || window.is_maximized().unwrap_or(false) {
        return;
    }
    let (Ok(pos), Ok(size)) = (window.outer_position(), window.inner_size()) else {
        return;
    };
    save_window_rect(
        window.app_handle(),
        window.label(),
        WindowRect {
            x: pos.x,
            y: pos.y,
            width: size.width,
            height: size.height,
        },
    );
}

fn restore_window_geometry(window: &WebviewWindow, rect: &WindowRect, min_w: u32, min_h: u32) -> bool {
    if rect.x <= -10000 || rect.y <= -10000 || rect.width < min_w || rect.height < min_h {
        return false;
    }
    if !is_rect_on_any_monitor(window, rect) {
        return false;
    }
    let _ = window.set_size(tauri::Size::Physical(PhysicalSize::new(
        rect.width.max(min_w),
        rect.height.max(min_h),
    )));
    let _ = window.set_position(tauri::Position::Physical(PhysicalPosition::new(
        rect.x, rect.y,
    )));
    true
}

fn show_main_window(app: &AppHandle) {
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.unminimize();
        let _ = main_win.show();
        let _ = main_win.set_focus();
    }
}

fn toggle_mini_window_inner(
    app: &AppHandle,
    active_session_id: Option<String>,
) -> Result<bool, String> {
    if let Some(existing) = app.get_webview_window("mini") {
        capture_and_save_geometry(&existing);
        existing
            .close()
            .map_err(|e| format!("无法关闭伴学悬浮窗: {e}"))?;
        let _ = app.emit("ea-mini-closed", ());
        return Ok(false);
    }

    let cleaned_session = active_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let serialized_session =
        serde_json::to_string(&cleaned_session).unwrap_or_else(|_| "null".to_string());

    // Inject window identity before page scripts run; keep WebviewUrl strictly "index.html"
    // so Windows Tauri embedded asset resolver never fails on query-string paths.
    let init_script = format!(
        "window.__EA_MINI_WINDOW__ = true; window.__EA_MINI_SESSION_ID__ = {serialized_session};"
    );

    let mini_w = 360.0_f64;
    let mini_h = 520.0_f64;

    let mini = WebviewWindowBuilder::new(app, "mini", WebviewUrl::App("index.html".into()))
        .title("伴学悬浮窗")
        .inner_size(mini_w, mini_h)
        .min_inner_size(280.0, 360.0)
        .resizable(true)
        .decorations(false)
        .transparent(true)
        .background_color(Color(0, 0, 0, 0))
        .shadow(false)
        .always_on_top(true)
        .initialization_script(&init_script)
        .build()
        .map_err(|e| format!("无法创建伴学悬浮窗: {e}"))?;

    // Restore last saved mini window position/size if valid on a connected monitor; else dock bottom-right
    let state = load_window_state(app);
    let restored = state
        .mini
        .as_ref()
        .is_some_and(|rect| restore_window_geometry(&mini, rect, 280, 360));

    if !restored {
        if let Some(main_win) = app.get_webview_window("main") {
            if let Ok(Some(monitor)) = main_win.current_monitor() {
                let scale = monitor.scale_factor();
                let screen_w = monitor.size().width as f64 / scale;
                let screen_h = monitor.size().height as f64 / scale;
                let pos_x = (screen_w - mini_w - 28.0).max(16.0);
                let pos_y = (screen_h - mini_h - 68.0).max(24.0);
                let _ = mini.set_position(tauri::Position::Logical(LogicalPosition::new(
                    pos_x, pos_y,
                )));
            }
        }
    }

    let app_for_close = app.clone();
    mini.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            let _ = app_for_close.emit("ea-mini-closed", ());
        }
    });

    Ok(true)
}

#[tauri::command]
fn set_always_on_top(window: WebviewWindow, pinned: bool) -> Result<(), String> {
    window
        .set_always_on_top(pinned)
        .map_err(|e| format!("无法切换置顶状态: {e}"))
}

#[tauri::command]
async fn toggle_mini_window(
    app: AppHandle,
    active_session_id: Option<String>,
) -> Result<bool, String> {
    toggle_mini_window_inner(&app, active_session_id)
}

#[tauri::command]
async fn close_mini_window(app: AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("mini") {
        capture_and_save_geometry(&existing);
        existing
            .close()
            .map_err(|e| format!("无法关闭伴学悬浮窗: {e}"))?;
    }
    let _ = app.emit("ea-mini-closed", ());
    Ok(())
}

#[tauri::command]
fn broadcast_sync(app: AppHandle, source_window: String) -> Result<(), String> {
    app.emit("ea-store-sync", source_window)
        .map_err(|e| format!("跨窗口同步广播失败: {e}"))
}

#[tauri::command]
fn set_desktop_zoom(app: AppHandle, mode: String, factor: f64) -> Result<f64, String> {
    let normalized_mode = if mode.trim().eq_ignore_ascii_case("manual") {
        "manual"
    } else {
        "auto"
    };
    let clamped = clamp_zoom(factor);
    {
        let zoom_state = app.state::<Mutex<ZoomConfig>>();
        let mut cfg = zoom_state
            .lock()
            .map_err(|_| "缩放状态锁不可用".to_string())?;
        cfg.mode = normalized_mode.to_string();
        cfg.manual_factor = clamped;
    }
    save_zoom_pref(&app, normalized_mode, clamped);
    Ok(apply_main_zoom(&app, true))
}

#[tauri::command]
fn get_desktop_zoom(app: AppHandle) -> Result<f64, String> {
    let zoom_state = app.state::<Mutex<ZoomConfig>>();
    let cfg = zoom_state
        .lock()
        .map_err(|_| "缩放状态锁不可用".to_string())?;
    Ok(cfg.last_applied_pct as f64 / 100.0)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shortcut = Shortcut::new(Some(Modifiers::ALT | Modifiers::SHIFT), Code::KeyG);

    tauri::Builder::default()
        .manage(Mutex::new(ZoomConfig::default()))
        .plugin(tauri_plugin_http::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, sc, event| {
                    if sc == &shortcut && event.state() == ShortcutState::Pressed {
                        let _ = toggle_mini_window_inner(app, None);
                    }
                })
                .build(),
        )
        .setup(|app| {
            let handle = app.handle();

            // 1. Restore main window geometry and zoom preference if valid on a connected monitor
            if let Some(main_win) = handle.get_webview_window("main") {
                let state = load_window_state(handle);
                if let Some(rect) = state.main.as_ref() {
                    let _ = restore_window_geometry(&main_win, rect, 340, 480);
                }
                {
                    let zoom_state = handle.state::<Mutex<ZoomConfig>>();
                    if let Ok(mut cfg) = zoom_state.lock() {
                        if let Some(mode) = state.zoom_mode.as_deref() {
                            cfg.mode = if mode.eq_ignore_ascii_case("manual") {
                                "manual".to_string()
                            } else {
                                "auto".to_string()
                            };
                        }
                        if let Some(factor) = state.zoom_factor {
                            cfg.manual_factor = clamp_zoom(factor);
                        }
                    };
                }
                let _ = apply_main_zoom(handle, true);
            }

            // 2. Build system tray icon & context menu
            if let (Ok(show_item), Ok(mini_item), Ok(quit_item)) = (
                MenuItem::with_id(handle, "show_main", "显示主窗口", true, None::<&str>),
                MenuItem::with_id(
                    handle,
                    "toggle_mini",
                    "伴学悬浮窗 (Alt+Shift+G)",
                    true,
                    None::<&str>,
                ),
                MenuItem::with_id(handle, "quit", "退出", true, None::<&str>),
            ) {
                if let Ok(menu) = Menu::with_items(handle, &[&show_item, &mini_item, &quit_item]) {
                    let mut builder = TrayIconBuilder::with_id("ge-fera-tray")
                        .menu(&menu)
                        .tooltip("ge-fēra")
                        .show_menu_on_left_click(false)
                        .on_menu_event(|app, event| match event.id().as_ref() {
                            "show_main" => show_main_window(app),
                            "toggle_mini" => {
                                let _ = toggle_mini_window_inner(app, None);
                            }
                            "quit" => {
                                if let Some(main_win) = app.get_webview_window("main") {
                                    capture_and_save_geometry(&main_win);
                                }
                                if let Some(mini_win) = app.get_webview_window("mini") {
                                    capture_and_save_geometry(&mini_win);
                                }
                                app.exit(0);
                            }
                            _ => {}
                        })
                        .on_tray_icon_event(|tray, event| {
                            if let TrayIconEvent::Click {
                                button: MouseButton::Left,
                                button_state: MouseButtonState::Up,
                                ..
                            } = event
                            {
                                show_main_window(tray.app_handle());
                            }
                        });
                    if let Some(icon) = app.default_window_icon() {
                        builder = builder.icon(icon.clone());
                    }
                    let _ = builder.build(app);
                }
            }

            // 3. Register global shortcut Alt+Shift+G (graceful fallback if occupied by another app)
            let shortcut_reg =
                Shortcut::new(Some(Modifiers::ALT | Modifiers::SHIFT), Code::KeyG);
            if let Err(err) = app.global_shortcut().register(shortcut_reg) {
                eprintln!("[ge-fēra] Failed to register Alt+Shift+G global shortcut: {err}");
            }

            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::Moved(_) | WindowEvent::CloseRequested { .. } => {
                if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                    capture_and_save_geometry(&wv);
                }
            }
            WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
                if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                    capture_and_save_geometry(&wv);
                }
                if window.label() == "main" {
                    let _ = apply_main_zoom(window.app_handle(), false);
                }
            }
            WindowEvent::Destroyed => {
                // Closing the main window cleanly closes the companion mini window as well
                if window.label() == "main" {
                    if let Some(mini) = window.app_handle().get_webview_window("mini") {
                        capture_and_save_geometry(&mini);
                        let _ = mini.close();
                    }
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            set_always_on_top,
            toggle_mini_window,
            close_mini_window,
            broadcast_sync,
            set_desktop_zoom,
            get_desktop_zoom
        ])
        .run(tauri::generate_context!())
        .expect("error while running Electronic Apprentice desktop app");
}
