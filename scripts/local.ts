// 本机运行（L1）：把 PocketBase、迁移、钩子和打包好的网页装到仓库之外，由 Windows 外壳在后台拉起。
// 目录见 scripts/local-layout.ts 和 docs/deploy.md 的“本机运行”。
//
//   npm run local            安装或更新：打包网页，停掉外壳和这份 PocketBase，打一份更新前备份，
//                            复制过去；外壳原来开着就重新打开
//   npm run local -- serve   只启动这份 PocketBase（前台运行，Ctrl+C 停）：外壳拉不起来时顶着用，
//                            第一次装好后也用它建后台账号
//
// 不直接用仓库里的文件运行：仓库切到别的分支时，真数据会跑到那个分支的迁移和钩子。
import { execFile, spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  chmod,
  copyFile,
  cp,
  mkdir,
  readdir,
  readFile,
  readlink,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { connect } from "node:net";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

import { zipSync, type Zippable } from "fflate";

import {
  LOCAL_PORT,
  LOCAL_URL,
  localLayout,
  type LocalLayout,
} from "./local-layout.ts";
import { ensurePocketBase, pocketBaseArgs } from "./pocketbase.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
/** 留几份更新前备份，和服务器上的发布前备份一样（deploy/remote-deploy.sh 的 keep_backups） */
const KEEP_PRE_UPDATE = 10;
/** 和 PocketBase 自己的备份排除的一样（也和 deploy/remote-deploy.sh 一样），后台能直接恢复 */
const BACKUP_EXCLUDE = [
  "backups",
  ".pb_temp_to_delete",
  ".notify",
  ".autocert_cache",
  "lost+found",
];
/** 外壳的程序名（Cargo 的包名），带 --quit 再打开一次，正在运行的那个会正常退出 */
const SHELL_NAME = "todo-ledger";
const POCKETBASE_NAME = "pocketbase";

/** 外壳读的启动方式，字段和 src-tauri/src/local_server.rs 的 `Launch` 一致 */
interface LaunchConfig {
  url: string;
  program: string;
  args: string[];
  env: Record<string, string>;
  log: string;
}

const layout = localLayout();
const command = process.argv.slice(2);

if (command[0] === "serve") {
  await serve(layout);
} else if (command.length === 0) {
  await install(layout);
} else {
  throw new Error("用法：npm run local | npm run local -- serve");
}

async function install(layout: LocalLayout) {
  const version = await confirmCheckout();
  // 先打包：打包失败时，正在用的那一版不受影响
  run(process.execPath, [
    path.join(ROOT, "node_modules/vite/bin/vite.js"),
    "build",
  ]);
  const pocketBase = await ensurePocketBase();
  const firstInstall = !existsSync(path.join(layout.data, "data.db"));

  const shells = await stopRunning(layout);
  if (!firstInstall) await preUpdateBackup(layout);
  await installApp(layout, pocketBase, version);
  await writeJson(layout.launch, launchConfig(layout, pocketBase));
  console.log(`\n已安装 ${version}\n位置：${layout.root}`);

  for (const shell of shells) {
    spawn(shell, [], { detached: true, stdio: "ignore" }).unref();
  }
  if (shells.length > 0) {
    console.log("外壳已重新打开。");
  } else if (firstInstall) {
    console.log(
      `\n第一次安装：先运行 npm run local -- serve，打开它打印的链接建后台的超级管理员，` +
        `再到后台（${LOCAL_URL}/_/）的 users 表里建登录账号，Ctrl+C 停掉；然后打开 todo-ledger。`,
    );
  } else {
    console.log("打开 todo-ledger，它会自己拉起 PocketBase。");
  }
}

/** 只启动这份 PocketBase，参数和外壳拉起时完全一样（都读 launch.json）。 */
async function serve(layout: LocalLayout) {
  if (!existsSync(layout.launch))
    throw new Error("还没装，先运行 npm run local");
  if (await isListening(LOCAL_PORT)) {
    console.log(`已经在运行了（可能是外壳拉起的）。后台：${LOCAL_URL}/_/`);
    return;
  }
  const launch = JSON.parse(
    await readFile(layout.launch, "utf8"),
  ) as LaunchConfig;
  const server = spawn(launch.program, launch.args, {
    stdio: "inherit",
    env: { ...process.env, ...launch.env },
  });
  server.on("exit", (code) => process.exit(code ?? 0));
}

/**
 * 装的是仓库当前的样子。不在 main 上、或者有没提交的改动时先问一句：
 * 真数据会跑这一版的迁移，改了表就回不去了（只能用更新前备份恢复）。
 */
async function confirmCheckout(): Promise<string> {
  const git = (...args: string[]) =>
    spawnSync("git", args, { cwd: ROOT, encoding: "utf8" }).stdout.trim();
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  const commit = git("rev-parse", "--short", "HEAD");
  const dirty = git("status", "--porcelain") !== "";
  const version = `${branch}@${commit}${dirty ? "（有没提交的改动）" : ""}`;
  if (branch === "main" && !dirty) return version;

  console.log(`要安装的是 ${version}，不是 main 上提交过的版本。`);
  console.log("真数据会跑这一版的迁移和钩子，改了表就只能用更新前备份恢复。");
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answer = await prompt.question("继续安装吗？(y/N) ");
  prompt.close();
  if (answer.trim().toLowerCase() !== "y") process.exit(1);
  return version;
}

function launchConfig(layout: LocalLayout, pocketBase: string): LaunchConfig {
  return {
    url: LOCAL_URL,
    program: path.join(layout.app, path.basename(pocketBase)),
    args: [
      "serve",
      `--http=127.0.0.1:${LOCAL_PORT}`,
      ...pocketBaseArgs(layout.data, layout.app),
    ],
    env: {},
    log: layout.log,
  };
}

/**
 * 停掉外壳（让它正常退出，它会关掉自己拉起的 PocketBase、存好窗口位置）和这份 PocketBase
 * （比如 `npm run local -- serve` 开着的）。返回停掉的外壳，装完再打开。
 * 开发用的 PocketBase（`npm run pb`，程序在仓库的 .pocketbase/ 里）不碰。
 */
async function stopRunning(layout: LocalLayout): Promise<string[]> {
  const shells = await findProcesses(SHELL_NAME);
  const shellPaths = [...new Set(shells.map((shell) => shell.path))];
  for (const shell of shellPaths) {
    spawnSync(shell, ["--quit"], { stdio: "ignore", timeout: 10_000 });
  }
  await waitForExit(shells, "外壳");

  const servers = (await findProcesses(POCKETBASE_NAME)).filter((server) =>
    isInside(server.path, layout.app),
  );
  for (const server of servers) process.kill(server.pid);
  await waitForExit(servers, "PocketBase");
  return shellPaths;
}

interface RunningProcess {
  pid: number;
  path: string;
}

/** 按程序名找正在运行的进程和它的程序路径。 */
async function findProcesses(name: string): Promise<RunningProcess[]> {
  if (process.platform === "win32") {
    // 路径里可能有中文（用户名），PowerShell 的输出编码随系统，所以转成 Base64 再传回来
    const script =
      `Get-Process -Name '${name}' -ErrorAction SilentlyContinue | Where-Object { $_.Path } | ` +
      `ForEach-Object { "$($_.Id) $([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($_.Path)))" }`;
    const { stdout } = await promisify(execFile)("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      script,
    ]);
    return stdout
      .split(/\r?\n/)
      .filter((line) => line.trim() !== "")
      .map((line) => {
        const [pid = "", encoded = ""] = line.trim().split(" ");
        return {
          pid: Number(pid),
          path: Buffer.from(encoded, "base64").toString("utf8"),
        };
      });
  }
  // 不是 Windows（只为了在别的系统上试）：读 /proc
  const found: RunningProcess[] = [];
  for (const entry of await readdir("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const exe = await readlink(`/proc/${entry}/exe`);
      if (path.basename(exe) === name)
        found.push({ pid: Number(entry), path: exe });
    } catch {
      // 别人的进程、或者已经退出了
    }
  }
  return found;
}

async function waitForExit(processes: RunningProcess[], label: string) {
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const deadline = Date.now() + 10_000;
  while (processes.some(({ pid }) => alive(pid))) {
    if (Date.now() > deadline) {
      throw new Error(
        `${label}没有退出（进程 ${processes.map(({ pid }) => pid).join("、")}）`,
      );
    }
    await sleep(200);
  }
}

/**
 * 更新前备份：PocketBase 停着的时候把数据目录打包，格式和它自己的备份一样，放进后台的 Backups。
 * 只留最近几份更新前备份。
 */
async function preUpdateBackup(layout: LocalLayout) {
  const files: Zippable = {};
  const collect = async (dir: string, prefix: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (BACKUP_EXCLUDE.includes(name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await collect(full, `${name}/`);
      else if (entry.isFile())
        files[name] = new Uint8Array(await readFile(full));
    }
  };
  await collect(layout.data, "");
  const zip = zipSync(files);
  const name = `pre_update_${utcStamp()}.zip`;

  const dir = path.join(layout.data, "backups");
  await writeAtomic(path.join(dir, name), zip);
  await keepNewest(dir, "pre_update_", KEEP_PRE_UPDATE);
  console.log(`更新前备份：${path.join(dir, name)}`);
}

/** 新版本先放进 app.new，再把 app 换成 app.prev、app.new 换成 app。 */
async function installApp(
  layout: LocalLayout,
  pocketBase: string,
  version: string,
) {
  const next = `${layout.app}.new`;
  await rm(next, { recursive: true, force: true });
  await mkdir(next, { recursive: true });
  const program = path.join(next, path.basename(pocketBase));
  await copyFile(pocketBase, program);
  await chmod(program, 0o755);
  for (const dir of ["pb_migrations", "pb_hooks", "dist"]) {
    await cp(path.join(ROOT, dir), path.join(next, dir), { recursive: true });
  }
  await writeFile(
    path.join(next, "version.txt"),
    `${version} 安装于 ${new Date().toISOString()}\n`,
  );

  await rm(layout.previousApp, { recursive: true, force: true });
  if (existsSync(layout.app))
    await renameWithRetry(layout.app, layout.previousApp);
  await renameWithRetry(next, layout.app);
}

/** Windows 上进程刚退出、或者杀毒软件正在扫刚复制的文件时，改名会暂时失败。 */
async function renameWithRetry(from: string, to: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (attempt >= 10) {
        throw new Error(
          `改不了名：${from}。打开着它里面的文件夹或文件的话先关掉，再重试。`,
          {
            cause: error,
          },
        );
      }
      await sleep(500);
    }
  }
}

/** 文件名以 prefix 开头的 zip 只留按名字排最后的 keep 份（名字里是时间，按名字排就是从旧到新）。 */
async function keepNewest(dir: string, prefix: string, keep: number) {
  const names = (await readdir(dir))
    .filter((name) => name.startsWith(prefix) && name.endsWith(".zip"))
    .sort();
  for (const name of names.slice(0, Math.max(0, names.length - keep))) {
    await rm(path.join(dir, name));
  }
}

/** 先写临时文件再改名，不会留下写了一半的备份。 */
async function writeAtomic(file: string, data: Uint8Array) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.partial`, data);
  await rename(`${file}.partial`, file);
}

async function writeJson(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
}

function isInside(file: string, dir: string): boolean {
  const relative = path.relative(dir, file);
  return (
    relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative)
  );
}

function isListening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port, timeout: 500 });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

/** 20261113_153000，和服务器上的 pre_deploy_*.zip 一样是 UTC */
function utcStamp(): string {
  return new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace("T", "_")
    .slice(0, 15);
}

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
