// 发布后，开着的页面自己换成新版本，不用关掉再打开。
// 打包时 vite.config.ts 用打包出的全部文件算出版本号，写进 index.html 的 <meta> 和 /version.json：
// 内容不变版本号就不变，只改了钩子、迁移的发布不会让页面刷新。
// 推送断开又连上时（src/data/realtime.ts）取一次 version.json，和这一页的不一样就是换了版本。
import { toast } from "sonner";

import { copy } from "../copy";
import { hasWritesInFlight } from "../data/writes";
import { VERSION_FILE, VERSION_META } from "./appVersionNames";
import { PREF_PREFIX } from "./devicePrefs";

/** 这个页面为哪个版本自动刷新过。存在 sessionStorage：刷新后还在，关掉页面就没了 */
const RELOADED_FOR = `${PREF_PREFIX}reloaded-for`;

export type NewVersionAction = "none" | "reload" | "prompt";

/**
 * 查到服务器上的版本号以后怎么做。只比一样不一样：回退到旧版本也要换过去。
 * busy 是现在刷新会不会丢东西；reloadedFor 是这个页面上次为哪个版本自动刷新过。
 */
export function newVersionAction(check: {
  running: string;
  latest: string;
  busy: boolean;
  reloadedFor: string | null;
}): NewVersionAction {
  if (check.latest === check.running) return "none";
  // 为这个版本刷新过，拿到的却还是旧页面（浏览器用了缓存里的；回退时碰到过，见 pb_hooks/static.pb.js）：
  // 不再自动刷新，免得每次重新连上都刷一遍
  if (check.busy || check.reloadedFor === check.latest) return "prompt";
  return "reload";
}

/** 推送重新连上时调：服务器上的网页换了版本，空闲就直接刷新，正忙就提示一条，点了再刷新。 */
export async function checkForNewVersion(): Promise<void> {
  const running = runningVersion();
  if (running === null) return; // 开发时（npm run dev）没有版本号，Vite 自己热更新
  const latest = await fetchLatestVersion();
  if (latest === null) return; // 没取到就算了，下次连上再看
  const action = newVersionAction({
    running,
    latest,
    busy: isBusy(),
    reloadedFor: readReloadedFor(),
  });
  if (action === "reload") {
    writeReloadedFor(latest);
    // 停在的页面、滚到哪、写了一半的字本来就会恢复（docs/milestones.md 的“关掉再打开”）
    location.reload();
  } else if (action === "prompt") {
    toast(copy.newVersion.ready, {
      id: "new-version", // 再查到时换掉原来那条，不叠成好几条
      duration: Infinity,
      action: {
        label: copy.newVersion.reload,
        onClick: () => location.reload(),
      },
    });
  }
}

/** 这一页的版本号，打包时写进 index.html；开发时没有。 */
function runningVersion(): string | null {
  const meta = document.querySelector<HTMLMetaElement>(
    `meta[name="${VERSION_META}"]`,
  );
  return meta?.content || null;
}

/** 服务器上现在的版本号；断网、服务器又停了、文件不对时是 null。 */
async function fetchLatestVersion(): Promise<string | null> {
  try {
    // 不用浏览器缓存里的，每次都问服务器；文件只有几十个字节
    const response = await fetch(`/${VERSION_FILE}`, { cache: "no-store" });
    if (!response.ok) return null;
    const body = (await response.json()) as { version?: unknown };
    return typeof body.version === "string" ? body.version : null;
  } catch {
    return null;
  }
}

/**
 * 现在刷新会不会丢东西：
 * - 有写入还没等到服务器回复：刷新会把它打断，不知道存上没有；
 * - 开着对话框（选标签、拆分、编辑……）：对话框刷新后不恢复，里面填了一半的会丢；
 * - 光标在写了字的输入框里：正在打字；灵感的就地编辑刷新后也不恢复。
 */
function isBusy(): boolean {
  if (hasWritesInFlight()) return true;
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) {
    return true;
  }
  const field = document.activeElement;
  return (
    (field instanceof HTMLInputElement ||
      field instanceof HTMLTextAreaElement) &&
    field.value !== ""
  );
}

function readReloadedFor(): string | null {
  try {
    return sessionStorage.getItem(RELOADED_FOR);
  } catch {
    return null;
  }
}

function writeReloadedFor(version: string): void {
  try {
    sessionStorage.setItem(RELOADED_FOR, version);
  } catch {
    // 存不上就少了防连刷的那一道，照样刷新
  }
}
