// Windows 外壳（src-tauri）：`npm run desktop` 本机调试，`npm run desktop:build` 打安装包。
// 服务器网址和界面文案（src/copy.ts）在编译时通过环境变量交给 Rust，应用名交给 Tauri 的配置。
import { run as tauri } from "@tauri-apps/cli";

import { copy } from "../src/copy.ts";

const command = process.argv[2];
if (command !== "dev" && command !== "build") {
  throw new Error("用法：node scripts/desktop.ts dev|build");
}

// 本机调试默认加载 `npm run dev` 的页面；打安装包必须给服务器网址
const url =
  process.env.APP_URL ??
  (command === "dev" ? "http://localhost:5173" : undefined);
if (!url) throw new Error("打安装包要给服务器网址：APP_URL=https://你的域名");

process.env.TODO_LEDGER_URL = url;
process.env.TODO_LEDGER_NAME = copy.app.name;
process.env.TODO_LEDGER_MENU_SHOW = copy.desktop.show;
process.env.TODO_LEDGER_MENU_QUIT = copy.desktop.quit;

await tauri(
  [command, "--config", JSON.stringify({ productName: copy.app.name })],
  "tauri",
);
