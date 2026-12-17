//! Segundo plano: ícone na bandeja, fechar sem encerrar e iniciar com o Windows.
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WindowEvent};
use tauri_plugin_autostart::ManagerExt;

pub static KEEP_RUNNING: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub fn set_background(enabled: bool) {
    KEEP_RUNNING.store(enabled, Ordering::Relaxed);
}

/// Liga/desliga e devolve o estado real lido do Windows.
#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: Option<bool>) -> Result<bool, String> {
    let auto = app.autolaunch();
    if let Some(on) = enabled {
        if on { auto.enable() } else { auto.disable() }.map_err(|e| e.to_string())?;
    }
    auto.is_enabled().map_err(|e| e.to_string())
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_ignore_cursor_events(false);
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

pub fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        if KEEP_RUNNING.load(Ordering::Relaxed) {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Abrir Note+", true, None::<&str>)?;
    let hide = MenuItem::with_id(app, "hide", "Ocultar", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Fechar Note+", true, None::<&str>)?;
    let mut tray = TrayIconBuilder::new()
        .tooltip("Note+")
        .menu(&Menu::with_items(app, &[&open, &hide, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "open" => show(app),
            "hide" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                show(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    // Iniciado pelo Windows: fica só na bandeja.
    if std::env::args().any(|a| a == "--hidden") {
        if let Some(w) = app.get_webview_window("main") {
            w.hide()?;
        }
    }
    Ok(())
}
