// 本机运行（L1、L2）：把 PocketBase、迁移、钩子和打包好的网页装到仓库之外，由 Windows 外壳在后台拉起。
// 目录见 scripts/local-layout.ts 和 docs/deploy.md 的“本机运行”。
//
//   npm run local                          安装或更新：打包网页，停掉外壳和这份 PocketBase，打一份更新前备份，
//                                          复制过去；外壳原来开着就重新打开
//   npm run local -- --dir <文件夹>          同上，装到别的文件夹（比如 D 盘），记住以后不用再给；
//                                          --default-dir 回到默认位置。原来的位置有数据、新位置没有时，
//                                          把数据复制过去，原来的留着
//   npm run local -- --backup-dir <文件夹>   同上，顺带设定备份文件夹（OneDrive 里的一个文件夹），记住以后不用再给；
//                                          --no-backup-dir 不再拷
//   （不用 "" 表示“不要”：Windows PowerShell 5.1 调用程序时会把空字符串参数丢掉）
//   npm run local -- serve                 只启动这份 PocketBase（前台运行，Ctrl+C 停）：外壳拉不起来时顶着用，
//                                          第一次装好后也用它建后台账号
//   npm run local -- restore <备份.zip>     用一份备份换掉现在的数据（先打一份恢复前备份）。
//                                          PocketBase 后台的“恢复”在 Windows 上不能用：它要重启自己，Windows 上做不到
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
import { parseArgs, promisify } from "node:util";

import { unzipSync, zipSync, type Zippable } from "fflate";

import {
  BACKUP_DIR_ENV,
  configFiles,
  defaultRoot,
  LOCAL_PORT,
  LOCAL_URL,
  localLayout,
  type LocalLayout,
} from "./local-layout.ts";
import { ensurePocketBase, pocketBaseArgs } from "./pocketbase.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
/**
 * 更新前、恢复前备份的文件名开头。各留几份，和服务器上的发布前备份一样
 * （deploy/remote-deploy.sh 的 keep_backups）。
 */
const PRE_UPDATE = "pre_update_";
const PRE_RESTORE = "pre_restore_";
const KEEP_MANUAL_BACKUPS = 10;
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

/** 记住的安装选项。空字符串是没设：装在默认位置、不拷备份 */
interface Options {
  /** 装在哪（程序和数据），默认是 defaultRoot() */
  dir: string;
  /** 备份文件夹 */
  backupDir: string;
}

const USAGE =
  "用法：npm run local [-- --dir <文件夹> | --default-dir] [--backup-dir <文件夹> | --no-backup-dir] " +
  "| npm run local -- serve | npm run local -- restore <备份.zip>";
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: "string" },
    "default-dir": { type: "boolean" },
    "backup-dir": { type: "string" },
    "no-backup-dir": { type: "boolean" },
  },
});
if (values.dir !== undefined && values["default-dir"]) throw new Error(USAGE);
if (values["backup-dir"] !== undefined && values["no-backup-dir"]) {
  throw new Error(USAGE);
}
/** 这次给的选项：undefined 是没给（沿用记住的），"" 是不要（默认位置、不拷） */
const dirArg = values["default-dir"] ? "" : values.dir;
const backupDirArg = values["no-backup-dir"] ? "" : values["backup-dir"];
const config = configFiles();
const saved = await readOptions();
const hasOptionArgs = dirArg !== undefined || backupDirArg !== undefined;

if (positionals[0] === "serve" && positionals.length === 1 && !hasOptionArgs) {
  await serve();
} else if (
  positionals[0] === "restore" &&
  positionals.length === 2 &&
  !hasOptionArgs
) {
  await restore(localLayout(rootOf(saved)), saved, positionals[1]!);
} else if (positionals.length === 0) {
  await install(saved, dirArg, backupDirArg);
} else {
  throw new Error(USAGE);
}

async function install(
  saved: Options,
  dirArg: string | undefined,
  backupDirArg: string | undefined,
) {
  const resolve = (arg: string | undefined, current: string) =>
    arg === undefined ? current : arg === "" ? "" : path.resolve(arg);
  const options = checkOptions({
    dir: resolve(dirArg, saved.dir),
    backupDir: resolve(backupDirArg, saved.backupDir),
  });
  const previous = localLayout(rootOf(saved));
  const layout = localLayout(rootOf(options));
  const moved = !samePath(previous.root, layout.root);
  // 换了位置，原来的位置有数据、新位置没有：把数据复制过去，原来的留着。
  // 两边都有（比如搬走以后又换回来，那边是旧的）：不知道要哪边的，停下来问人
  if (moved && hasData(previous) && hasData(layout)) {
    throw new Error(
      `${previous.root} 和 ${layout.root} 里都有数据，不知道要用哪一份。` +
        `把不要的那边的 pb_data 文件夹改名或删掉，再运行这条命令。`,
    );
  }
  const copyData = moved && hasData(previous);
  const version = await confirmCheckout();
  // 盘符不存在、没有权限之类的错，在停掉任何东西之前就报出来
  for (const dir of [layout.root, options.backupDir]) {
    if (!dir) continue;
    try {
      await mkdir(dir, { recursive: true });
    } catch (error) {
      throw new Error(`建不了文件夹 ${dir}：盘符不存在，或者没有权限`, {
        cause: error,
      });
    }
  }

  // 先打包：打包失败时，正在用的那一版不受影响
  run(process.execPath, [
    path.join(ROOT, "node_modules/vite/bin/vite.js"),
    "build",
  ]);
  const pocketBase = await ensurePocketBase();

  const shells = await stopRunning([previous.app, layout.app]);
  if (copyData) {
    await cp(previous.data, layout.data, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
  }
  const firstInstall = !hasData(layout);
  if (!firstInstall) await backupData(layout, PRE_UPDATE, options.backupDir);
  await installApp(layout, pocketBase, version);
  await writeJson(config.launch, launchConfig(layout, pocketBase, options));
  await writeJson(config.options, options);
  console.log(`\n已安装 ${version}\n位置：${layout.root}`);
  if (copyData) {
    console.log(
      `数据已从 ${previous.root} 复制过来。那边的文件夹没动，用一阵确认没问题后可以整个删掉。`,
    );
  }
  if (!options.backupDir) {
    console.log(
      "没设备份文件夹，备份只在本机。设定：npm run local -- --backup-dir <文件夹>",
    );
  } else {
    console.log(`备份文件夹：${options.backupDir}`);
    if (
      oneDriveFolders().length > 0 &&
      !oneDriveFolders().some((folder) => within(options.backupDir, folder))
    ) {
      console.log("提示：备份文件夹不在 OneDrive 里，备份不会传到云上。");
    }
  }

  if (reopen(shells)) {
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

/**
 * 用一份备份换掉现在的数据。PocketBase 停着的时候换：后台的“恢复”要 PocketBase 重启自己，
 * Windows 上做不到（它的文档写着恢复只在 UNIX 系统上能用）。
 * 先打一份恢复前备份；备份目录（pb_data/backups）留着不动，和后台的恢复一样。
 */
async function restore(layout: LocalLayout, options: Options, file: string) {
  const zip = unzipSync(new Uint8Array(await readFile(path.resolve(file))));
  const names = Object.keys(zip);
  if (!names.includes("data.db")) {
    throw new Error(`${file} 里没有 data.db，不是这个应用的备份`);
  }
  const target = `${layout.data}.restore`;
  const unsafe = names.find(
    (name) => !isInside(path.join(target, name), target),
  );
  if (unsafe) throw new Error(`${file} 里有不安全的路径：${unsafe}`);

  const shells = await stopRunning([layout.app]);
  if (hasData(layout)) {
    await backupData(layout, PRE_RESTORE, options.backupDir);
  }

  await rm(target, { recursive: true, force: true });
  for (const [name, data] of Object.entries(zip)) {
    // 备份里本来就不带备份目录；带了也不要，用现在的
    if (name.endsWith("/") || name.split("/")[0] === "backups") continue;
    await mkdir(path.dirname(path.join(target, name)), { recursive: true });
    await writeFile(path.join(target, name), data);
  }
  const backups = path.join(layout.data, "backups");
  if (existsSync(backups)) {
    await renameWithRetry(backups, path.join(target, "backups"));
  }
  const old = `${layout.data}.old`;
  await rm(old, { recursive: true, force: true });
  if (existsSync(layout.data)) await renameWithRetry(layout.data, old);
  await renameWithRetry(target, layout.data);
  await rm(old, { recursive: true, force: true });
  console.log(`已恢复：${path.resolve(file)}`);

  if (reopen(shells)) console.log("外壳已重新打开。");
  else console.log("打开 todo-ledger，它会自己拉起 PocketBase。");
}

/** 只启动这份 PocketBase，参数和外壳拉起时完全一样（都读 launch.json）。 */
async function serve() {
  if (!existsSync(config.launch))
    throw new Error("还没装，先运行 npm run local");
  if (await isListening(LOCAL_PORT)) {
    console.log(`已经在运行了（可能是外壳拉起的）。后台：${LOCAL_URL}/_/`);
    return;
  }
  const launch = JSON.parse(
    await readFile(config.launch, "utf8"),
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

async function readOptions(): Promise<Options> {
  const saved = existsSync(config.options)
    ? (JSON.parse(await readFile(config.options, "utf8")) as Partial<Options>)
    : {};
  return { dir: saved.dir ?? "", backupDir: saved.backupDir ?? "" };
}

function rootOf(options: Options): string {
  return options.dir || defaultRoot();
}

/** 数据目录放进同步文件夹，同步软件会在数据库写到一半时去读它；备份文件夹在数据目录里，备份会套进备份。 */
function checkOptions(options: Options): Options {
  const root = rootOf(options);
  if (within(root, ROOT)) {
    throw new Error(`不能装在仓库里（${ROOT}）：换分支、清理时会碰到真数据`);
  }
  for (const folder of oneDriveFolders()) {
    if (within(root, folder)) {
      throw new Error(
        `不能装在 OneDrive 里（${folder}）：它会在数据库写到一半时去同步。只有备份文件夹放在 OneDrive 里`,
      );
    }
  }
  const { backupDir } = options;
  if (backupDir && (within(backupDir, root) || within(root, backupDir))) {
    throw new Error(`备份文件夹不能和 ${root} 互相包含`);
  }
  return options;
}

/**
 * OneDrive 的同步文件夹。装了 OneDrive 的 Windows 上有这几个环境变量（个人版、工作或学校版）。
 * “桌面”“文档”开了 OneDrive 备份时也在这下面。
 */
function oneDriveFolders(): string[] {
  return [
    process.env.OneDrive,
    process.env.OneDriveConsumer,
    process.env.OneDriveCommercial,
  ].filter((folder): folder is string => !!folder);
}

function hasData(layout: LocalLayout): boolean {
  return existsSync(path.join(layout.data, "data.db"));
}

function launchConfig(
  layout: LocalLayout,
  pocketBase: string,
  options: Options,
): LaunchConfig {
  return {
    url: LOCAL_URL,
    program: path.join(layout.app, path.basename(pocketBase)),
    args: [
      "serve",
      `--http=127.0.0.1:${LOCAL_PORT}`,
      ...pocketBaseArgs(layout.data, layout.app),
    ],
    // 钩子从这里知道备份文件夹（pb_hooks/backups.js）
    env: options.backupDir ? { [BACKUP_DIR_ENV]: options.backupDir } : {},
    log: layout.log,
  };
}

/** 把停掉的外壳重新打开。返回有没有要打开的。 */
function reopen(shells: string[]): boolean {
  for (const shell of shells) {
    spawn(shell, [], { detached: true, stdio: "ignore" }).unref();
  }
  return shells.length > 0;
}

/**
 * 停掉外壳（让它正常退出，它会关掉自己拉起的 PocketBase、存好窗口位置）和这份 PocketBase
 * （比如 `npm run local -- serve` 开着的）。返回停掉的外壳，装完再打开。
 * 开发用的 PocketBase（`npm run pb`，程序在仓库的 .pocketbase/ 里）不碰。
 */
async function stopRunning(appDirs: string[]): Promise<string[]> {
  const shells = await findProcesses(SHELL_NAME);
  const shellPaths = [...new Set(shells.map((shell) => shell.path))];
  for (const shell of shellPaths) {
    spawnSync(shell, ["--quit"], { stdio: "ignore", timeout: 10_000 });
  }
  await waitForExit(shells, "外壳");

  const servers = (await findProcesses(POCKETBASE_NAME)).filter((server) =>
    appDirs.some((dir) => isInside(server.path, dir)),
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
    // 路径里可能有中文（用户名），PowerShell 的输出编码随系统，所以转成 Base64 再传回来。
    // 最后的 exit 0：一个都没找到时 Get-Process 算出错（错误信息被 SilentlyContinue 吞了），
    // powershell -Command 会以 1 退出，execFile 就当成失败
    const script =
      `Get-Process -Name '${name}' -ErrorAction SilentlyContinue | Where-Object { $_.Path } | ` +
      `ForEach-Object { "$($_.Id) $([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($_.Path)))" }; exit 0`;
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
 * 更新前、恢复前备份：PocketBase 停着的时候把数据目录打包，格式和它自己的备份一样，放进后台的 Backups。
 * 设了备份文件夹就拷一份过去。两边都只留最近几份同一种的。
 */
async function backupData(
  layout: LocalLayout,
  prefix: string,
  backupDir: string,
) {
  const files: Zippable = {};
  const collect = async (dir: string, parent: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const name = parent + entry.name;
      if (BACKUP_EXCLUDE.includes(name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await collect(full, `${name}/`);
      else if (entry.isFile())
        files[name] = new Uint8Array(await readFile(full));
    }
  };
  await collect(layout.data, "");
  const zip = zipSync(files);
  const name = `${prefix}${utcStamp()}.zip`;

  const dirs = [path.join(layout.data, "backups")];
  if (backupDir) dirs.push(backupDir);
  for (const dir of dirs) {
    await writeAtomic(path.join(dir, name), zip);
    await keepNewest(dir, prefix, KEEP_MANUAL_BACKUPS);
  }
  console.log(
    `${prefix === PRE_UPDATE ? "更新前" : "恢复前"}备份：${dirs.map((dir) => path.join(dir, name)).join("、")}`,
  );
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

/** 先写临时文件再改名：不会留下写了一半的备份，网盘的同步软件也不会拿到它。 */
async function writeAtomic(file: string, data: Uint8Array) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.partial`, data);
  await rename(`${file}.partial`, file);
}

async function writeJson(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
}

function samePath(a: string, b: string): boolean {
  return path.relative(a, b) === "";
}

/** file 就是 dir，或者在 dir 里面 */
function within(file: string, dir: string): boolean {
  return samePath(file, dir) || isInside(file, dir);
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
