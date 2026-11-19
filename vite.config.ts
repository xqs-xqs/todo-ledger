import { createHash } from "node:crypto";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

import { copy } from "./src/copy.ts";
import { VERSION_FILE, VERSION_META } from "./src/lib/appVersionNames.ts";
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

// 发布后开着的页面要知道服务器上的网页换没换（src/lib/appVersion.ts）：
// 用打包出的全部文件算一个版本号，写进 index.html 的 <meta> 和 version.json。
// 同一份代码打出来的版本号不变，只改了钩子、迁移的发布不会让开着的页面刷新。
const appVersion: Plugin = {
  name: "app-version",
  apply: "build",
  // 排在 Vite 自己的插件后面，这时 index.html 和别的文件都已经生成了
  enforce: "post",
  generateBundle(_options, bundle) {
    const hash = createHash("sha256");
    const files = Object.values(bundle).sort((a, b) =>
      a.fileName < b.fileName ? -1 : 1,
    );
    for (const file of files) {
      hash.update(`${file.fileName}\0`);
      hash.update(file.type === "chunk" ? file.code : file.source);
    }
    const version = hash.digest("hex").slice(0, 12);
    const html = bundle["index.html"];
    if (html?.type !== "asset" || typeof html.source !== "string") {
      throw new Error("打包结果里没有 index.html");
    }
    html.source = html.source.replace(
      "</head>",
      `  <meta name="${VERSION_META}" content="${version}" />\n  </head>`,
    );
    this.emitFile({
      type: "asset",
      fileName: VERSION_FILE,
      source: JSON.stringify({ version }),
    });
  },
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    appNameInHtml,
    themeInHtml,
    webManifest,
    appVersion,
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
