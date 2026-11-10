// todo-ledger 的 Windows 外壳：窗口加载服务器上的网页，界面和数据都在网页里。
// 这里只管托盘、关窗缩到托盘；开机自启由安装包登记（installer-hooks.nsh）。
// 服务器网址和界面文案在编译时由 scripts/desktop.ts 传进来（文案在 src/copy.ts）。

// 正式版不弹黑色的命令行窗口
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

/// 服务器网址，比如 https://example.com
const APP_URL: &str = env!("TODO_LEDGER_URL");
const APP_NAME: &str = env!("TODO_LEDGER_NAME");
const MENU_SHOW: &str = env!("TODO_LEDGER_MENU_SHOW");
const MENU_QUIT: &str = env!("TODO_LEDGER_MENU_QUIT");

const MAIN_WINDOW: &str = "main";
/// 开机自启时带上这个参数（安装包登记的启动命令里带着，见 installer-hooks.nsh）：
/// 这样启动只进托盘，不弹窗口
const AUTOSTART_ARG: &str = "--autostart";

fn main() {
    tauri::Builder::default()
        // 单实例要第一个注册：已经在运行时再打开，只把原来的窗口叫出来
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app)
        }))
        .setup(|app| {
            let autostarted = std::env::args().any(|arg| arg == AUTOSTART_ARG);
            WebviewWindowBuilder::new(app, MAIN_WINDOW, WebviewUrl::External(APP_URL.parse()?))
                .title(APP_NAME)
                .inner_size(960.0, 720.0)
                .min_inner_size(400.0, 500.0)
                .center()
                .visible(!autostarted)
                .build()?;
            build_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // 关窗只是藏到托盘，网页接着运行；真正退出走托盘菜单
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("启动失败");
}

/// 托盘：左键单击打开窗口，右键出菜单（打开、退出）。
fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", MENU_SHOW, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", MENU_QUIT, true, None::<&str>)?;
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip(APP_NAME)
        .menu(&Menu::with_items(app, &[&show, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main_window(app),
            "quit" => app.exit(0),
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
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}
