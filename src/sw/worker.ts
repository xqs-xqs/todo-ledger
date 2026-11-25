// 网页离线缓存（service worker，v0.2 M41）：没网时也能打开网页。打包成 dist/sw.js（vite.config.ts）。
// - 打开页面先问网络：联网时拿到的永远是服务器上现在的那一版，发布、回退都和没有它时一样。
//   拿到了顺带把这一版存进缓存：先把页面引用的文件存齐，最后才换缓存里的页面，
//   所以缓存里始终是完整的一版，中途断网也不会出现“新页面配旧脚本”的白屏。
// - 没网时打开任何页面都给缓存里的那一版。数据由网页自己的快照提供（src/data/snapshot.ts）。
// - 接口、后台不经过这里。
// 出了问题要撤掉：把 sw.js 换成一个只做 self.registration.unregister() 和清缓存的版本发布出去，
// 浏览器每次打开页面都会检查 sw.js 有没有变（缓存头是 no-cache，注册时 updateViaCache: "none"）。
import {
  SHELL_CACHE,
  SHELL_PAGE,
  shellUrls,
  stalePaths,
  strategyFor,
} from "./shell";

declare const self: ServiceWorkerGlobalScope;

self.addEventListener("install", (event) => {
  // 装好就接管，不等开着的页面都关掉：它只决定从哪儿取文件，不改页面的行为
  void self.skipWaiting();
  // 第一次装上时，这一页已经加载完了，没经过它：主动把服务器上的这一版存下来
  event.waitUntil(
    fetch(SHELL_PAGE, { cache: "no-cache" })
      .then((response) => (response.ok ? storeShell(response) : undefined))
      .catch(() => {}),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== SHELL_CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const strategy = strategyFor(
    request.method,
    new URL(request.url),
    self.location.origin,
    request.mode,
  );
  if (strategy === "page") event.respondWith(page(event));
  else if (strategy === "asset") event.respondWith(asset(request));
  else if (strategy === "static") event.respondWith(staticFile(request));
});

async function page(event: FetchEvent): Promise<Response> {
  try {
    const response = await fetch(event.request);
    const html = response.headers.get("Content-Type")?.includes("text/html");
    if (response.ok && html) event.waitUntil(storeShell(response.clone()));
    return response;
  } catch (error) {
    const cached = await (await caches.open(SHELL_CACHE)).match(SHELL_PAGE);
    if (cached) return cached;
    throw error;
  }
}

async function asset(request: Request): Promise<Response> {
  const cache = await caches.open(SHELL_CACHE);
  const path = new URL(request.url).pathname;
  try {
    await download(cache, path);
    const cached = await cache.match(path);
    if (cached) return cached;
  } catch {
    // 服务器上没有（404）或没连上：照常走网络，结果和没有缓存时一样
  }
  return fetch(request);
}

async function staticFile(request: Request): Promise<Response> {
  const cache = await caches.open(SHELL_CACHE);
  const path = new URL(request.url).pathname;
  try {
    const response = await fetch(request);
    // 缓存里有的（是某一版的一部分）顺带换成新的；别的不存
    if (response.ok && (await cache.match(path))) {
      await cache.put(path, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(path);
    if (cached) return cached;
    throw error;
  }
}

/** 正在下载的文件：页面加载脚本和存这一版同时要同一个文件时，只下一次 */
const downloading = new Map<string, Promise<void>>();

/** 缓存里没有就下载并存进去；服务器没给（不是 2xx）或没连上时抛错。 */
async function download(cache: Cache, path: string): Promise<void> {
  if (await cache.match(path)) return;
  let job = downloading.get(path);
  if (!job) {
    job = (async () => {
      const response = await fetch(path, { cache: "no-cache" });
      if (!response.ok) throw new Error(`${path}: ${response.status}`);
      await cache.put(path, response);
    })().finally(() => downloading.delete(path));
    downloading.set(path, job);
  }
  await job;
}

/** 一次只存一版：两次打开页面挨得很近时，后一次的清理不会删掉前一次正要用的文件 */
let storing: Promise<void> = Promise.resolve();

function storeShell(response: Response): Promise<void> {
  storing = storing.then(() => replaceShell(response)).catch(() => {});
  return storing;
}

/** 把这一版存进缓存：引用的文件存齐了才换页面，然后删掉上一版不再用的文件。缺一个就不换，留着上一版。 */
async function replaceShell(response: Response): Promise<void> {
  const html = await response.text();
  const urls = shellUrls(html);
  const cache = await caches.open(SHELL_CACHE);
  for (const url of urls) await download(cache, url);
  await cache.put(
    SHELL_PAGE,
    new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }),
  );
  const cached = (await cache.keys()).map(
    (request) => new URL(request.url).pathname,
  );
  for (const path of stalePaths(cached, urls)) await cache.delete(path);
}
