// `npm run icons`：从 icons/ 里的 SVG 生成各处用的图标。改了 SVG 后运行一次，生成的文件一起提交。
// 栅格化借用 Tauri CLI 的 `tauri icon`。
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { run as tauri } from "@tauri-apps/cli";

const ROOT = path.resolve(import.meta.dirname, "..");
const SOURCE = path.join(ROOT, "icons");
const WEB = path.join(ROOT, "public", "icons");

/** 网页用的 PNG：尺寸 → 文件名 */
const WEB_PNGS: Record<number, string> = {
  180: "apple-touch-icon.png",
  192: "icon-192.png",
  512: "icon-512.png",
};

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
} finally {
  await rm(temp, { recursive: true, force: true });
}
