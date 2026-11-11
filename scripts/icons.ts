// `npm run icons`：从 icons/ 里的 SVG 生成各处用的图标。改了 SVG 后运行一次，生成的文件一起提交。
// 栅格化借用 Tauri CLI 的 `tauri icon`。
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { run as tauri } from "@tauri-apps/cli";

const ROOT = path.resolve(import.meta.dirname, "..");
const SOURCE = path.join(ROOT, "icons");
const WEB = path.join(ROOT, "public", "icons");
const DESKTOP = path.join(ROOT, "src-tauri", "icons");

/** 网页用的 PNG：尺寸 → 文件名 */
const WEB_PNGS: Record<number, string> = {
  180: "apple-touch-icon.png",
  192: "icon-192.png",
  512: "icon-512.png",
};
/** 桌面端用的（tauri.conf.json 的 bundle.icon）：icon.ico 给安装包、窗口和托盘 */
const DESKTOP_FILES = [
  "32x32.png",
  "128x128.png",
  "128x128@2x.png",
  "icon.png",
  "icon.ico",
];

const temp = await mkdtemp(path.join(tmpdir(), "todo-ledger-icons-"));
try {
  // 网页：铺满的方块给 iPhone 主屏幕和 PWA（系统自己裁圆角），圆角的 SVG 给浏览器标签
  const sizes = Object.keys(WEB_PNGS).flatMap((size) => ["-p", size]);
  await tauri(
    ["icon", path.join(SOURCE, "app-square.svg"), "-o", temp, ...sizes],
    "tauri",
  );
  await mkdir(WEB, { recursive: true });
  for (const [size, name] of Object.entries(WEB_PNGS)) {
    await copyFile(
      path.join(temp, `${size}x${size}.png`),
      path.join(WEB, name),
    );
  }
  await copyFile(path.join(SOURCE, "app.svg"), path.join(WEB, "icon.svg"));

  // 桌面端：圆角的。`tauri icon` 会生成各平台的全套，只取 Windows 用到的
  const desktopTemp = path.join(temp, "desktop");
  await tauri(
    ["icon", path.join(SOURCE, "app.svg"), "-o", desktopTemp],
    "tauri",
  );
  await mkdir(DESKTOP, { recursive: true });
  for (const name of DESKTOP_FILES) {
    await copyFile(path.join(desktopTemp, name), path.join(DESKTOP, name));
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
