// 本机运行（L1）的目录和网址。`npm run local`（scripts/local.ts）按它安装，
// Windows 外壳按 LAUNCH_FILE 找到怎么启动 PocketBase（编译时由 scripts/desktop.ts 传过去）。
import { homedir } from "node:os";
import path from "node:path";

/** 和开发用的 8090（`npm run pb`）分开，验证 PR 时碰不到真数据 */
export const LOCAL_PORT = 8091;
/** 外壳加载的网址：打本机用的安装包时，仓库变量 APP_URL 设成它 */
export const LOCAL_URL = `http://127.0.0.1:${LOCAL_PORT}`;
/** 备份文件夹（网盘的同步文件夹）经这个环境变量交给 PocketBase 的钩子（pb_hooks/backups.js） */
export const BACKUP_DIR_ENV = "TODO_LEDGER_BACKUP_DIR";

/**
 * 默认装在 %LOCALAPPDATA% 下的这个文件夹。不放在外壳的安装目录（%LOCALAPPDATA%\todo-ledger）
 * 和它自己的数据目录里，免得卸载时被一起删掉。`npm run local -- --dir` 可以换到别处（比如 D 盘）。
 */
const DIR_NAME = "todo-ledger-data";

/**
 * launch.json 相对于 %LOCALAPPDATA% 的位置，外壳按它找。
 * 程序和数据换了位置，配置也一直在这里：外壳只认这一个地方，launch.json 里写的都是绝对路径。
 */
export const LAUNCH_FILE = path.join(DIR_NAME, "config", "launch.json");

/**
 * %LOCALAPPDATA%。在 Linux 上（只为了在没有 Windows 的地方试）是 ~/.local/share，
 * 和外壳的 `local_data_dir()` 取的是同一个地方。
 */
export function localAppData(): string {
  if (process.platform === "win32") {
    const dir = process.env.LOCALAPPDATA;
    if (!dir) throw new Error("找不到 %LOCALAPPDATA%");
    return dir;
  }
  return process.env.XDG_DATA_HOME ?? path.join(homedir(), ".local", "share");
}

/** 没给 --dir 时装在哪 */
export function defaultRoot(): string {
  return path.join(localAppData(), DIR_NAME);
}

/** 配置文件：不随 --dir 换位置 */
export function configFiles() {
  const dir = path.join(localAppData(), DIR_NAME, "config");
  return {
    dir,
    /** 外壳读的启动方式 */
    launch: path.join(dir, "launch.json"),
    /** 记住的安装选项（装在哪、备份文件夹） */
    options: path.join(dir, "options.json"),
  };
}

/** 程序和数据：在 root 下面，root 默认是 defaultRoot()，可以用 --dir 换 */
export function localLayout(root: string) {
  return {
    root,
    /** 正在用的版本：PocketBase、迁移、钩子、打包好的网页 */
    app: path.join(root, "app"),
    /** 上一版，回退用 */
    previousApp: path.join(root, "app.prev"),
    /** 数据（PocketBase 的 --dir），备份在它下面的 backups/ */
    data: path.join(root, "pb_data"),
    /** PocketBase 的输出，外壳在后台拉起它时没有命令行窗口 */
    log: path.join(root, "pocketbase.log"),
  };
}

export type LocalLayout = ReturnType<typeof localLayout>;
