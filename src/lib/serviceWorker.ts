// 注册网页离线缓存（service worker，见 src/sw/worker.ts）。
// 只在打包后的网页里注册：开发时（npm run dev）Vite 自己热更新，注册了反而会缓存住旧页面。
// 不支持的环境（个别 WebView）、没有 HTTPS 的网址（127.0.0.1 不算）里没有它，照常用，只是没网时打不开。

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  // 等页面加载完再注册，第一次打开时它下载缓存不和页面抢网速
  window.addEventListener("load", () => {
    // updateViaCache: "none"：检查 sw.js 有没有更新时不用浏览器缓存，发布了马上知道
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .catch(() => {});
  });
}
