// 在 Windows 外壳（src-tauri）里运行时才有的能力：系统通知、和外壳之间的三个信号。
// 浏览器和手机上不做任何事。外壳只给网页开放了这几样，见 src-tauri/src/main.rs。
import { invoke, isTauri } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";

/** 事件名和 src-tauri/src/main.rs 里的一致 */
const MINUTE_TICK = "minute-tick";
const WINDOW_FOCUSED = "window-focused";
const PAGE_LOADED = "page-loaded";

/** 是不是在 Windows 外壳里。 */
export const isDesktop = isTauri;

/**
 * 告诉外壳网页加载好了。外壳收到之前，每分钟重新打开一次服务器网址：
 * 开机自启时可能还没联网，窗口里是出错页，不重新打开就一整天都不会提醒。
 */
export function announcePageLoaded(): void {
  if (!isDesktop()) return;
  emit(PAGE_LOADED).catch((error: unknown) => console.error(error));
}

/** 外壳每分钟发一次信号，窗口藏在托盘里也照样发。 */
export function onMinuteTick(callback: () => void): () => void {
  return onShellEvent(MINUTE_TICK, callback);
}

/**
 * 外壳的窗口显示出来或拿到焦点。窗口藏进托盘再打开时，页面一直算“可见”，
 * 浏览器的 visibilitychange 不会触发，“切回前台”要靠这个信号。
 */
export function onWindowFocused(callback: () => void): () => void {
  return onShellEvent(WINDOW_FOCUSED, callback);
}

/** 弹一条系统通知。外壳拒绝或参数不对时抛错；系统最后有没有显示出来，这里不知道。 */
export async function notify(title: string, body: string): Promise<void> {
  // 直接调通知插件的命令：插件自带的 sendNotification 不返回结果，被拒绝了也不知道
  await invoke("plugin:notification|notify", { options: { title, body } });
}

/** 监听外壳发来的信号，返回取消监听的函数。不在外壳里时什么都不做。 */
function onShellEvent(name: string, callback: () => void): () => void {
  if (!isDesktop()) return () => {};
  const unlisten = listen(name, () => callback());
  unlisten.catch((error: unknown) => console.error(error));
  return () => void unlisten.then((stop) => stop()).catch(() => {});
}
