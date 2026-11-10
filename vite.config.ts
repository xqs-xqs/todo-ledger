import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

import { copy } from "./src/copy.ts";

// index.html 里的 %APP_NAME% 换成文案文件里的应用名，名称只在 src/copy.ts 改
const appNameInHtml: Plugin = {
  name: "app-name-in-html",
  transformIndexHtml: (html) => html.replaceAll("%APP_NAME%", copy.app.name),
};

export default defineConfig({
  plugins: [react(), tailwindcss(), appNameInHtml],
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
