// todo-ledger 的 Windows 外壳：窗口加载网页，界面和数据都在网页里。
// 这里只管托盘、关窗缩到托盘、记住窗口的大小和位置、给网页的收尾提醒发系统通知、把网页里的链接交给系统浏览器；
// 本机运行时（PocketBase 在这台电脑上）还负责拉起它，见 local_server.rs。
// 开机自启由安装包登记（installer-hooks.nsh）。
// 网址和界面文案在编译时由 scripts/desktop.ts 传进来（文案在 src/copy.ts）。

// 正式版不弹黑色的命令行窗口
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod local_server;

use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

use tauri::ipc::CapabilityBuilder;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{
    AppHandle, Emitter, Listener, Manager, PhysicalSize, RunEvent, Url, WebviewUrl,
    WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

use local_server::LocalServer;

/// 网页的网址：服务器（https://example.com），或者本机运行时的 http://127.0.0.1:8091
const APP_URL: &str = env!("TODO_LEDGER_URL");
const APP_NAME: &str = env!("TODO_LEDGER_NAME");
const MENU_SHOW: &str = env!("TODO_LEDGER_MENU_SHOW");
const MENU_QUIT: &str = env!("TODO_LEDGER_MENU_QUIT");
/// launch.json 相对于 %LOCALAPPDATA% 的位置（scripts/local-layout.ts 的 LAUNCH_FILE）
const LAUNCH_FILE: &str = env!("TODO_LEDGER_LAUNCH_FILE");

const MAIN_WINDOW: &str = "main";
/// 开机自启时带上这个参数（安装包登记的启动命令里带着，见 installer-hooks.nsh）：
/// 这样启动只进托盘，不弹窗口
const AUTOSTART_ARG: &str = "--autostart";
/// 带这个参数再打开一次，正在运行的那个会正常退出（`npm run local` 更新前用它）
const QUIT_ARG: &str = "--quit";
// 和网页之间的三个信号，src/lib/desktop.ts 里用同样的名字。
/// 每分钟发给网页：检查要不要提醒，顺带让设置和登录保持新鲜
const MINUTE_TICK: &str = "minute-tick";
/// 窗口显示出来或拿到焦点时发给网页：按“切回前台”重新拉取数据
const WINDOW_FOCUSED: &str = "window-focused";
/// 网页加载好后发来
const PAGE_LOADED: &str = "page-loaded";

/// 记住窗口的大小、位置和是否最大化。显没显示不记：开机自启只进托盘，其余时候都显示
const WINDOW_STATE: StateFlags = StateFlags::SIZE
    .union(StateFlags::POSITION)
    .union(StateFlags::MAXIMIZED);
/// 拉起本机的 PocketBase 后最多等它多久开始监听
const SERVER_START_TIMEOUT: Duration = Duration::from_secs(15);

fn main() {
    let app = tauri::Builder::default()
        // 单实例要第一个注册：已经在运行时再打开，只把原来的窗口叫出来；带 --quit 的让它退出
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if args.iter().any(|arg| arg == QUIT_ARG) {
                app.exit(0);
            } else {
                show_main_window(app);
            }
        }))
        // 插件只在退出时存一次；这里关窗只是藏进托盘，所以藏起来、失去焦点时也存（on_window_event）
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(WINDOW_STATE)
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        // 把链接交给系统浏览器。网页只能用它打开 http(s) 网址（见下面的权限）
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // 没有在运行的，要它退出的这一个也不用启动了
            if std::env::args().any(|arg| arg == QUIT_ARG) {
                std::process::exit(0);
            }
            let app_url: Url = APP_URL.parse()?;
            // 网页只能发通知、收发事件、用系统浏览器打开 http(s) 网址，外壳的其他能力一概不开放
            app.add_capability(
                CapabilityBuilder::new("server-page")
                    .remote(APP_URL.to_string())
                    .window(MAIN_WINDOW)
                    .permission("notification:allow-notify")
                    .permission("core:event:allow-listen")
                    .permission("core:event:allow-unlisten")
                    .permission("core:event:allow-emit")
                    // 网页里的链接由网页自己交过来（src/lib/desktop.ts 的 openLinksInBrowser）
                    .permission_scoped(
                        "opener:allow-open-url",
                        vec![
                            serde_json::json!({ "url": "http://*" }),
                            serde_json::json!({ "url": "https://*" }),
                        ],
                        Vec::new(),
                    ),
            )?;
            // 本机运行时先把 PocketBase 拉起来、等它开始监听，再加载网页；拉不起来照常加载，每分钟重试
            let server = Arc::new(LocalServer::load(
                &app.path().local_data_dir()?.join(LAUNCH_FILE),
                &app_url,
            ));
            server.ensure_running(SERVER_START_TIMEOUT);
            app.manage(server.clone());
            // 网页每次开始加载都清掉，加载好了网页自己发信号来
            let page_loaded = Arc::new(AtomicBool::new(false));
            let flag = page_loaded.clone();
            app.listen(PAGE_LOADED, move |_| flag.store(true, Ordering::Relaxed));
            let flag = page_loaded.clone();
            let handle = app.handle().clone();
            let mut window =
                WebviewWindowBuilder::new(app, MAIN_WINDOW, WebviewUrl::External(app_url.clone()))
                    .title(APP_NAME)
                    .inner_size(960.0, 720.0)
                    .min_inner_size(400.0, 500.0);
            // 记下的位置还在某块屏幕上，建窗口时窗口状态插件会把大小、位置、最大化都恢复回去。
            // 不在了（拔了外接屏）或者第一次打开，插件只恢复大小，这里按那个大小放到主屏中间，
            // 比屏幕还大就缩到放得下。在建窗口时就定好，不建好再挪：窗口藏着时，有的系统上读到的大小不准
            let saved = saved_window(app.handle());
            if !saved
                .as_ref()
                .is_some_and(|saved| on_some_monitor(app.handle(), saved))
            {
                if let (Some(saved), Some(monitor)) = (&saved, app.primary_monitor()?) {
                    let size = PhysicalSize::new(saved.width, saved.height)
                        .to_logical::<f64>(monitor.scale_factor());
                    window = window.inner_size(size.width, size.height);
                }
                window = window.center().prevent_overflow();
            }
            let window = window
                // 摆好位置再显示，免得看到窗口跳
                .visible(false)
                .on_page_load(move |_, payload| {
                    if payload.event() == PageLoadEvent::Started {
                        flag.store(false, Ordering::Relaxed);
                    }
                })
                // 网页想开新窗口（window.open 之类）时用系统浏览器打开，不在外壳里开新窗口。
                // 网页里的链接不靠这里：在 WebView2 里点 target="_blank" 的链接，实测没走到这里，
                // 由网页自己拦下点击交过来（src/lib/desktop.ts 的 openLinksInBrowser）
                .on_new_window(move |url, _| {
                    open_in_browser(&handle, &url);
                    NewWindowResponse::Deny
                })
                .build()?;
            if !std::env::args().any(|arg| arg == AUTOSTART_ARG) {
                window.show()?;
                window.set_focus()?;
            }
            build_tray(app.handle())?;
            // 点通知打开窗口（Windows 上只认还在屏幕上的通知，进了通知中心的点了没反应）
            let handle = app.handle().clone();
            app.notification()
                .on_action(move |_| show_main_window(&handle))?;
            start_minute_ticks(app.handle().clone(), app_url, page_loaded, server);
            Ok(())
        })
        .on_window_event(|window, event| match event {
            // 关窗只是藏到托盘，网页接着运行；真正退出走托盘菜单
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                save_window_state(window.app_handle());
                let _ = window.hide();
            }
            WindowEvent::Focused(true) => tell_page_window_focused(window.app_handle()),
            // 挪完、拉完窗口一般会点别处；关机时外壳可能来不及正常退出，平时就存着
            WindowEvent::Focused(false) => save_window_state(window.app_handle()),
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("启动失败");
    app.run(|app, event| {
        // 从托盘退出、或者被 --quit 叫退出时，关掉自己拉起的 PocketBase
        if let RunEvent::Exit = event
            && let Some(server) = app.try_state::<Arc<LocalServer>>()
        {
            server.stop();
        }
    });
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

fn save_window_state(app: &AppHandle) {
    let _ = app.save_window_state(WINDOW_STATE);
}

/// 窗口状态插件存的那份记录里用得着的几项（插件的 `WindowState` 不公开，字段名照它的写）。
/// 都是物理像素，宽高是窗口内容区的大小。
#[derive(serde::Deserialize)]
struct SavedWindow {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

/// 读窗口状态插件记下的主窗口。没记过（第一次打开）或读不了时是 None。
fn saved_window(app: &AppHandle) -> Option<SavedWindow> {
    let path = app.path().app_config_dir().ok()?.join(app.filename());
    let bytes = std::fs::read(path).ok()?;
    serde_json::from_slice::<HashMap<String, SavedWindow>>(&bytes)
        .ok()?
        .remove(MAIN_WINDOW)
}

/// 记下的位置还在某块屏幕上吗。插件只在这时才把窗口挪回去，判断方法和它的 `intersects` 一样：
/// 窗口有一个角在屏幕里。
fn on_some_monitor(app: &AppHandle, saved: &SavedWindow) -> bool {
    let (right, bottom) = (saved.x + saved.width as i32, saved.y + saved.height as i32);
    let corners = [
        (saved.x, saved.y),
        (right, saved.y),
        (saved.x, bottom),
        (right, bottom),
    ];
    app.available_monitors().is_ok_and(|monitors| {
        monitors.iter().any(|monitor| {
            let (left, top) = (monitor.position().x, monitor.position().y);
            let (width, height) = (monitor.size().width as i32, monitor.size().height as i32);
            corners
                .iter()
                .any(|&(x, y)| x >= left && x < left + width && y >= top && y < top + height)
        })
    })
}

/// 网页里的链接都是 http(s) 的（src/domain/pools.ts 的 normalizeUrl），别的协议一律不交给系统，
/// 免得被拿去打开本机的文件或程序。
fn open_in_browser(app: &AppHandle, url: &Url) {
    if matches!(url.scheme(), "http" | "https") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

/// 每分钟叫一次网页：检查要不要提醒（规则在网页里，src/domain/reminder.ts），
/// 顺带隔一阵重取设置、续期登录。
/// 窗口藏在托盘里时，网页自己的定时器可能被系统降频，所以由这边来叫。
/// 网页还没加载起来（比如开机自启时还没联网，窗口里是出错页），就重新打开网址，
/// 不然一整天都不会提醒。本机运行时 PocketBase 停了（比如崩了）就重新拉起，再重新打开网页。
fn start_minute_ticks(
    app: AppHandle,
    url: Url,
    page_loaded: Arc<AtomicBool>,
    server: Arc<LocalServer>,
) {
    thread::spawn(move || {
        loop {
            thread::sleep(Duration::from_secs(60));
            let restarted = server.ensure_running(SERVER_START_TIMEOUT);
            if page_loaded.load(Ordering::Relaxed) && !restarted {
                let _ = app.emit_to(MAIN_WINDOW, MINUTE_TICK, ());
            } else if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
                let _ = window.navigate(url.clone());
            }
        }
    });
}
