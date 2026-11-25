// 离线状态（v0.2 M41）：最近一次读取没连上服务器、改用了本机的快照（src/data/snapshot.ts），就是离线。
// 离线时只能看和新增，修改、收尾的按钮都不能点（PRD“离线”）：新增不会和别处的修改冲突，修改会。
// 离线后每隔一会儿问一次服务器，连上了就把数据全部重新取一次；推送重新连上、切回前台时的重新取也会让它回到联网。
import { useSyncExternalStore } from "react";

/** 离线时隔多久问一次服务器 */
export const RECONNECT_CHECK_MS = 10_000;

let offline = false;
const listeners = new Set<() => void>();
let checkTimer: ReturnType<typeof setInterval> | undefined;
/** 连上服务器之后要做的事（重新取数据），由 queryClient.ts 接上，免得这里和它互相引用 */
let onReconnect: () => void = () => {};

export function setOnReconnect(run: () => void): void {
  onReconnect = run;
}

export function isOffline(): boolean {
  return offline;
}

export function markOffline(): void {
  if (offline) return;
  offline = true;
  notify();
  if (typeof window === "undefined") return;
  checkTimer = setInterval(() => void checkServer(), RECONNECT_CHECK_MS);
  window.addEventListener("online", onBrowserOnline);
}

export function markOnline(): void {
  if (!offline) return;
  offline = false;
  clearInterval(checkTimer);
  if (typeof window !== "undefined") {
    window.removeEventListener("online", onBrowserOnline);
  }
  notify();
}

/** 现在是不是离线。界面按它把修改的按钮置灰、标“离线 · 数据截至 xx:xx”。 */
export function useOffline(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => offline,
    () => false,
  );
}

function notify() {
  for (const listener of listeners) listener();
}

const onBrowserOnline = () => void checkServer();

/** 服务器回话了就算联网，重新取数据；取的时候用的仍是正常的读取，取到了快照也跟着更新。 */
async function checkServer(): Promise<void> {
  try {
    const response = await fetch("/api/health", { cache: "no-store" });
    if (!response.ok) return;
  } catch {
    return;
  }
  markOnline();
  onReconnect();
}
