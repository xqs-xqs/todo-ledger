// 网页离线缓存（service worker）里能单独测的部分：哪些请求怎么处理、一版网页由哪些文件组成。
// 事件的接线在 worker.ts。这里只用浏览器页面和 service worker 都有的东西（URL、字符串），两边的类型检查都能过。

/** 缓存的名字。改了缓存的格式就换一个名字，新的 service worker 启用时删掉别的 */
export const SHELL_CACHE = "todo-ledger-shell-v1";

/** 缓存里的页面存在这个路径下；没网时打开任何页面都给它 */
export const SHELL_PAGE = "/";

/**
 * 一个请求怎么处理：
 * - page：打开页面。先问网络，拿到了顺带把这一版存进缓存；没网时给缓存里的那一版。
 * - asset：`/assets/` 下的打包文件。文件名带内容哈希，缓存里有就直接用，没有再取。
 * - static：图标、manifest 这类。先问网络，没网时用缓存里的。
 * - pass：不管，照常走网络。接口、后台、别的网站，还有不是 GET 的请求。
 */
export type Strategy = "page" | "asset" | "static" | "pass";

export function strategyFor(
  method: string,
  url: URL,
  origin: string,
  mode: string,
): Strategy {
  if (method !== "GET" || url.origin !== origin) return "pass";
  const path = url.pathname;
  if (path.startsWith("/api/") || path.startsWith("/_/")) return "pass";
  if (mode === "navigate") return "page";
  if (path.startsWith("/assets/")) return "asset";
  // 页面里用 fetch 取的 index.html（看有没有发布新版本，src/lib/newVersion.ts）要的就是服务器上现在的，
  // 不能拿缓存的充数；它也不能顺带存进缓存，不然页面换了、引用的文件还没存齐
  if (path === SHELL_PAGE || path === "/index.html") return "pass";
  return "static";
}

/**
 * 页面引用的同源文件（`/assets/` 下的脚本和样式、图标、manifest），去掉重复的。
 * 这些和页面一起才是完整的一版：存齐了它们才换缓存里的页面。
 */
export function shellUrls(html: string): string[] {
  const urls = [...html.matchAll(/(?:src|href)="(\/(?!\/)[^"]*)"/g)].map(
    (match) => match[1] ?? "",
  );
  return [...new Set(urls)];
}

/** 换了一版之后，缓存里哪些路径不再用得上（页面本身留着）。 */
export function stalePaths(
  cached: readonly string[],
  current: readonly string[],
): string[] {
  return cached.filter(
    (path) => path !== SHELL_PAGE && !current.includes(path),
  );
}
