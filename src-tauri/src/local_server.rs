// 本机运行（L1）：PocketBase 跑在这台电脑上时，由外壳在后台拉起，外壳退出时关掉。
// 怎么启动写在 launch.json 里，由 `npm run local` 生成（scripts/local.ts）：程序、参数（和 `npm run pb`
// 同一个函数生成）、环境变量（备份文件夹）、日志文件。外壳只照着做，不自己拼路径和参数。
// launch.json 里的网址和外壳编译进去的不一样时什么都不做：指向服务器的外壳、加载 `npm run dev` 的调试版本
// 都不会去拉起本机的 PocketBase。

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use serde::Deserialize;
use tauri::Url;

/// launch.json 的内容，字段和 scripts/local.ts 的 `LaunchConfig` 一致
#[derive(Deserialize)]
struct Launch {
    url: String,
    program: PathBuf,
    args: Vec<String>,
    #[serde(default)]
    env: HashMap<String, String>,
    /// PocketBase 的输出写到这里（没有命令行窗口，出错时看它）
    log: PathBuf,
}

/// 在后台拉起的那一份 PocketBase。
pub struct LocalServer {
    /// 不归外壳管时（没有 launch.json、读不了、网址对不上）是 None，各个方法什么都不做
    launch: Option<(Launch, SocketAddr)>,
    /// 外壳自己拉起的进程。端口原来就有人在听（比如 `npm run local -- serve`）时不拉，退出时也不关
    child: Mutex<Option<Child>>,
}

impl LocalServer {
    pub fn load(path: &Path, app_url: &Url) -> Self {
        let launch = fs::read(path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Launch>(&bytes).ok())
            .and_then(|launch| {
                let url = Url::parse(&launch.url).ok()?;
                if url.origin() != app_url.origin() {
                    return None;
                }
                let addr = url.socket_addrs(|| None).ok()?.into_iter().next()?;
                Some((launch, addr))
            });
        Self {
            launch,
            child: Mutex::new(None),
        }
    }

    /// 端口没人监听、自己拉起的也不在运行时，拉起 PocketBase，等它开始监听。
    /// 返回这次有没有拉起来：拉起来了，调用方要重新打开网页。
    pub fn ensure_running(&self, timeout: Duration) -> bool {
        let Some((launch, addr)) = &self.launch else {
            return false;
        };
        let mut child = self.child.lock().unwrap();
        // 自己拉起的还在运行（可能还没开始监听），不再拉一个
        if let Some(running) = child.as_mut()
            && matches!(running.try_wait(), Ok(None))
        {
            return false;
        }
        if is_listening(addr) {
            return false;
        }
        let mut started = match spawn(launch) {
            Ok(started) => started,
            Err(error) => {
                log_error(&launch.log, &format!("启动 PocketBase 失败：{error}"));
                return false;
            }
        };
        let deadline = Instant::now() + timeout;
        while Instant::now() < deadline {
            if is_listening(addr) {
                *child = Some(started);
                return true;
            }
            // 起不来（比如迁移出错）就别等了，原因在日志里
            if !matches!(started.try_wait(), Ok(None)) {
                return false;
            }
            thread::sleep(Duration::from_millis(100));
        }
        // 超时还没监听，留着它接着启动；下一次检查时不会再拉一个
        *child = Some(started);
        false
    }

    /// 关掉自己拉起的那个。
    /// Windows 上是直接结束进程（没有给命令行程序发“请退出”的简单办法）：
    /// SQLite 写进去的事务不会因为进程被结束而丢，PocketBase 下次启动时会清掉没做完的临时文件。
    pub fn stop(&self) {
        if let Some(mut child) = self.child.lock().unwrap().take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn spawn(launch: &Launch) -> std::io::Result<Child> {
    let log = File::create(&launch.log)?;
    let mut command = Command::new(&launch.program);
    command
        .args(&launch.args)
        .envs(&launch.env)
        .stdin(Stdio::null())
        .stdout(log.try_clone()?)
        .stderr(log);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // 不给 PocketBase 开命令行窗口
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command.spawn()
}

fn is_listening(addr: &SocketAddr) -> bool {
    TcpStream::connect_timeout(addr, Duration::from_millis(300)).is_ok()
}

/// 没有命令行窗口，出错原因写进 PocketBase 的日志文件，`npm run local -- serve` 也能看到。
fn log_error(log: &Path, message: &str) {
    eprintln!("{message}");
    if let Ok(mut file) = File::options().create(true).append(true).open(log) {
        let _ = writeln!(file, "{message}");
    }
}
