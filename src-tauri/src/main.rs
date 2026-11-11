// todo-ledger 的 Windows 外壳：窗口加载服务器上的网页，界面和数据都在网页里。
// 这里只管托盘、关窗缩到托盘，以及给网页的收尾提醒发系统通知；开机自启由安装包登记（installer-hooks.nsh）。
// 服务器网址和界面文案在编译时由 scripts/desktop.ts 传进来（文案在 src/copy.ts）。

// 正式版不弹黑色的命令行窗口
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

use tauri::ipc::CapabilityBuilder;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Emitter, Listener, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_notification::NotificationExt;

/// 服务器网址，比如 https://example.com
const APP_URL: &str = env!("TODO_LEDGER_URL");
const APP_NAME: &str = env!("TODO_LEDGER_NAME");
const MENU_SHOW: &str = env!("TODO_LEDGER_MENU_SHOW");
const MENU_QUIT: &str = env!("TODO_LEDGER_MENU_QUIT");

const MAIN_WINDOW: &str = "main";
/// 开机自启时带上这个参数（安装包登记的启动命令里带着，见 installer-hooks.nsh）：
/// 这样启动只进托盘，不弹窗口
const AUTOSTART_ARG: &str = "--autostart";
// 和网页之间的三个信号，src/lib/desktop.ts 里用同样的名字。
/// 每分钟发给网页：检查要不要提醒，顺带让设置和登录保持新鲜
const MINUTE_TICK: &str = "minute-tick";
/// 窗口显示出来或拿到焦点时发给网页：按“切回前台”重新拉取数据
const WINDOW_FOCUSED: &str = "window-focused";
/// 网页加载好后发来
const PAGE_LOADED: &str = "page-loaded";

fn main() {
    tauri::Builder::default()
        // 单实例要第一个注册：已经在运行时再打开，只把原来的窗口叫出来
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app)
        }))
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            // 服务器上的网页只能发通知、收发事件，外壳的其他能力一概不开放
            app.add_capability(
                CapabilityBuilder::new("server-page")
                    .remote(APP_URL.to_string())
                    .window(MAIN_WINDOW)
                    .permission("notification:allow-notify")
                    .permission("core:event:allow-listen")
                    .permission("core:event:allow-unlisten")
                    .permission("core:event:allow-emit"),
            )?;
            // 网页每次开始加载都清掉，加载好了网页自己发信号来
            let page_loaded = Arc::new(AtomicBool::new(false));
            let flag = page_loaded.clone();
            app.listen(PAGE_LOADED, move |_| flag.store(true, Ordering::Relaxed));
            let flag = page_loaded.clone();
            let autostarted = std::env::args().any(|arg| arg == AUTOSTART_ARG);
            WebviewWindowBuilder::new(app, MAIN_WINDOW, WebviewUrl::External(APP_URL.parse()?))
                .title(APP_NAME)
                .inner_size(960.0, 720.0)
                .min_inner_size(400.0, 500.0)
                .center()
                .visible(!autostarted)
                .on_page_load(move |_, payload| {
                    if payload.event() == PageLoadEvent::Started {
                        flag.store(false, Ordering::Relaxed);
                    }
                })
                .build()?;
            build_tray(app.handle())?;
            // 点通知打开窗口（Windows 上只认还在屏幕上的通知，进了通知中心的点了没反应）
            let handle = app.handle().clone();
            app.notification()
                .on_action(move |_| show_main_window(&handle))?;
            start_reminder_ticks(app.handle().clone(), page_loaded);
            Ok(())
        })
        .on_window_event(|window, event| match event {
            // 关窗只是藏到托盘，网页接着运行；真正退出走托盘菜单
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = window.hide();
            }
            WindowEvent::Focused(true) => tell_page_window_focused(window.app_handle()),
            _ => {}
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
    // 系统不一定把焦点给过来（比如从通知点进来），所以显示时也说一声
    tell_page_window_focused(app);
}

/// 窗口藏进托盘再打开，网页自己察觉不到（页面一直算“可见”），由这边告诉它该刷新了。
fn tell_page_window_focused(app: &AppHandle) {
    let _ = app.emit_to(MAIN_WINDOW, WINDOW_FOCUSED, ());
}

/// 每分钟叫一次网页：检查要不要提醒（规则在网页里，src/domain/reminder.ts），
/// 顺带隔一阵重取设置、续期登录。
/// 窗口藏在托盘里时，网页自己的定时器可能被系统降频，所以由这边来叫。
/// 网页还没加载起来（比如开机自启时还没联网，窗口里是出错页），就重新打开服务器网址，
/// 不然一整天都不会提醒。
fn start_reminder_ticks(app: AppHandle, page_loaded: Arc<AtomicBool>) {
    thread::spawn(move || {
        loop {
            thread::sleep(Duration::from_secs(60));
            if page_loaded.load(Ordering::Relaxed) {
                let _ = app.emit_to(MAIN_WINDOW, MINUTE_TICK, ());
            } else if let (Some(window), Ok(url)) =
                (app.get_webview_window(MAIN_WINDOW), APP_URL.parse())
            {
                let _ = window.navigate(url);
            }
        }
    });
}
