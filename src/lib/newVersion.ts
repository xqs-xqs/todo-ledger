// 发布后，开着的页面提示“已发布新版本”，点一下刷新，不用关掉再打开。
// 推送断开又连上时（src/data/realtime.ts；每次发布服务器都会重启）取一次服务器上的 index.html，
// 看它引用的 /assets/ 文件这一页有没有加载：文件名带内容哈希，网页一改名字就变，不用另算版本号。
// 只提示不自动刷新：点不点、什么时候点由人定，不用判断现在刷新会不会丢东西。
import { toast } from "sonner";

import { copy } from "../copy";

const TOAST_ID = "new-version";

/** 页面里引用的 /assets/ 文件（打包出的脚本和样式）。 */
export function assetUrls(html: string): string[] {
  return [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(
    (match) => match[1] ?? "",
  );
}

/**
 * 服务器上的页面引用了这一页没加载的文件，就是网页换了版本（回退到旧版本也算）。
 * 反过来不算：这一页运行中可能多加载了别的文件。
 */
export function isNewVersion(running: string[], latest: string[]): boolean {
  // 开发时（npm run dev）页面不从 /assets/ 加载，Vite 自己热更新；没取到正常的页面也不算
  if (running.length === 0 || latest.length === 0) return false;
  return latest.some((url) => !running.includes(url));
}

/** 推送重新连上时调：网页换了版本就在顶上提示一条，点“刷新”才刷新。 */
export async function checkForNewVersion(): Promise<void> {
  const latest = await fetchLatestPage();
  if (latest === null) return; // 没取到就算了，下次连上再看
  if (isNewVersion(assetUrls(document.head.outerHTML), assetUrls(latest))) {
    toast(copy.newVersion.ready, {
      id: TOAST_ID, // 再查到时换掉原来那条，不叠成好几条
      duration: Infinity,
      action: {
        label: copy.newVersion.reload,
        onClick: () => location.reload(),
      },
    });
  } else {
    toast.dismiss(TOAST_ID); // 又回退到了这一页的版本
  }
}

/** 服务器上现在的 index.html；断网、服务器又停了时是 null。 */
async function fetchLatestPage(): Promise<string | null> {
  try {
    const response = await fetch("/", { cache: "no-store" });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}
