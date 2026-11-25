import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

import { copy } from "./src/copy.ts";
import { themeBootScript } from "./src/lib/theme.ts";

// index.html 里的 %APP_NAME% 换成文案文件里的应用名，名称只在 src/copy.ts 改
const appNameInHtml: Plugin = {
  name: "app-name-in-html",
  transformIndexHtml: (html) => html.replaceAll("%APP_NAME%", copy.app.name),
};

// 手动定的日夜模式在 <head> 里先设上，页面画出来之前就是对的（见 src/lib/theme.ts）
const themeInHtml: Plugin = {
  name: "theme-in-html",
  transformIndexHtml: () => [
    { tag: "script", children: themeBootScript(), injectTo: "head" },
  ],
};

// PWA 的 manifest 也从文案文件取名字：开发时现做现给，打包时写进 dist/
const MANIFEST_FILE = "manifest.webmanifest";
const manifest = JSON.stringify({
  name: copy.app.name,
  short_name: copy.app.name,
  start_url: "/",
  scope: "/",
  display: "standalone",
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    {
      src: "/icons/icon-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
  ],
});
const webManifest: Plugin = {
  name: "web-manifest",
  configureServer(server) {
    server.middlewares.use(`/${MANIFEST_FILE}`, (_request, response) => {
      response.setHeader("Content-Type", "application/manifest+json");
      response.end(manifest);
    });
  },
  generateBundle() {
    this.emitFile({ type: "asset", fileName: MANIFEST_FILE, source: manifest });
  },
};

// 网页离线缓存（v0.2 M41）：src/sw/worker.ts 单独打成 dist/sw.js。
// 它要放在网站根目录、名字固定，才管得到整个网站；只在打包时有，开发时不注册（src/lib/serviceWorker.ts）。
const serviceWorker: Plugin = {
  name: "service-worker",
  apply: "build",
  buildStart() {
    this.emitFile({ type: "chunk", id: "src/sw/worker.ts", fileName: "sw.js" });
  },
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    appNameInHtml,
    themeInHtml,
    webManifest,
    serviceWorker,
  ],
  server: {
    // 前端用同源地址访问 PocketBase；开发时把接口转给 `npm run pb` 起的本机服务
    proxy: { "/api": "http://127.0.0.1:8090" },
  },
  resolve: {
    // "@/..." 按 tsconfig.json 的 paths 解析
    tsconfigPaths: true,
  },
  test: {
    // 默认 node 环境：domain 是纯函数，不需要模拟浏览器
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
