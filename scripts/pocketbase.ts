// 下载固定版本的 PocketBase，并给出启动参数。`npm run pb` 和集成测试共用。
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { unzipSync } from "fflate";

export const PB_VERSION = "0.40.6";

/** zip 的 SHA-256，取自该版本发布页的 checksums.txt。升级版本时一起换。 */
const TARGETS: Record<string, { name: string; sha256: string }> = {
  "win32-x64": {
    name: "windows_amd64",
    sha256: "33a2a1d255cadded77346fc7f5de37dca21ba4bad0d9cae0235a50b3b703d6d9",
  },
  "linux-x64": {
    name: "linux_amd64",
    sha256: "0e1f609158ed945f809f8a02ae012aa0427129c66ebb63c1aee76f2c0309373f",
  },
};

const ROOT = path.resolve(import.meta.dirname, "..");
const CACHE_DIR = path.join(ROOT, ".pocketbase");
const EXE_NAME = process.platform === "win32" ? "pocketbase.exe" : "pocketbase";

/** 返回 PocketBase 可执行文件的路径；本机还没有就先下载、校验、解压。 */
export async function ensurePocketBase(): Promise<string> {
  const target = TARGETS[`${process.platform}-${process.arch}`];
  if (!target) {
    throw new Error(
      `下载脚本还不支持 ${process.platform}-${process.arch}，要在 scripts/pocketbase.ts 里补上它的校验值。`,
    );
  }

  const exePath = path.join(CACHE_DIR, PB_VERSION, EXE_NAME);
  if (existsSync(exePath)) return exePath;

  const zipName = `pocketbase_${PB_VERSION}_${target.name}.zip`;
  const zipPath = path.join(CACHE_DIR, zipName);
  const url = `https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/${zipName}`;

  await mkdir(path.dirname(exePath), { recursive: true });
  // zip 已经在缓存目录里（比如手动下载的）就不再联网
  if (!existsSync(zipPath)) {
    console.log(`下载 PocketBase ${PB_VERSION}：${url}`);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await writeFile(zipPath, new Uint8Array(await response.arrayBuffer()));
    } catch (error) {
      throw new Error(
        `下载失败。可以用浏览器下载 ${url}，放到 ${zipPath} 后重试；` +
          `走代理的话先设好 HTTPS_PROXY 和 NODE_USE_ENV_PROXY=1。`,
        { cause: error },
      );
    }
  }

  const zip = await readFile(zipPath);
  const sha256 = createHash("sha256").update(zip).digest("hex");
  if (sha256 !== target.sha256) {
    throw new Error(
      `${zipPath} 校验不通过（文件不完整或被改过），删掉它后重试。`,
    );
  }

  const exe = unzipSync(zip, { filter: (file) => file.name === EXE_NAME })[
    EXE_NAME
  ];
  if (!exe) throw new Error(`${zipName} 里没有 ${EXE_NAME}`);
  // 先写临时文件再改名，避免留下写了一半的可执行文件
  await writeFile(`${exePath}.tmp`, exe, { mode: 0o755 });
  await rename(`${exePath}.tmp`, exePath);
  return exePath;
}

/**
 * 所有命令共用的参数：数据目录由调用方给，迁移、钩子和网页从 appDir 取。
 * 本机（`npm run pb`、集成测试）的 appDir 是仓库根目录；服务器上是发布包，
 * 它的启动脚本由 scripts/release.ts 用这个函数生成，所以两边的参数不会走样。
 */
export function pocketBaseArgs(dataDir: string, appDir = ROOT): string[] {
  return [
    `--dir=${dataDir}`,
    `--migrationsDir=${path.join(appDir, "pb_migrations")}`,
    `--hooksDir=${path.join(appDir, "pb_hooks")}`,
    // 打包好的网页。本机 `npm run build` 之后，http://127.0.0.1:8090 就是上线后的样子
    `--publicDir=${path.join(appDir, "dist")}`,
    // 表结构只从手写的迁移来：在后台改表不自动生成迁移文件
    "--automigrate=false",
  ];
}

export const DEV_DATA_DIR = path.join(ROOT, "pb_data");
