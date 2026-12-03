// 集成测试用：起一个真实的 PocketBase（临时数据目录、随机端口），跑仓库里的迁移和钩子。
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { ensurePocketBase, pocketBaseArgs } from "../../scripts/pocketbase.ts";

const SUPERUSER = { email: "admin@example.com", password: "test-admin-pass" };
/** 普通用户的账号，用 SDK 登录时要用 */
export const USER = { email: "user@example.com", password: "test-user-pass" };

export interface ApiResponse<T> {
  status: number;
  body: T;
}

/** 发一个 JSON 请求。T 是调用方期望的响应体形状，不做运行时校验。 */
export type Api = <T = unknown>(
  method: string,
  path: string,
  body?: unknown,
) => Promise<ApiResponse<T>>;

export interface TestServer {
  /** 服务器地址，比如给 PocketBase SDK 用 */
  url: string;
  /** 临时的数据目录（pb_data），测备份时往里面放文件 */
  dataDir: string;
  /** 未登录 */
  anonymous: Api;
  /** 以普通用户登录，应用里就是这个身份 */
  user: Api;
  /** 以超级用户登录，相当于后台 */
  superuser: Api;
  stop: () => Promise<void>;
}

export async function startPocketBase(
  options: {
    /** 换一个网页目录（默认是仓库的 dist/），测静态文件时用 */
    publicDir?: string;
    /** 给 PocketBase 进程额外的环境变量，比如备份文件夹、时区 */
    env?: Record<string, string>;
    /**
     * 测迁移怎么转已有的记录：建库时只跑到这个迁移（文件名，含它），
     * 然后 beforeServe 往库里放旧格式的数据，服务器启动时把后面的迁移跑完。
     */
    migrateUpTo?: string;
    /** 建好库、服务器启动前做点什么，拿到的是数据目录 */
    beforeServe?: (dataDir: string) => void | Promise<void>;
  } = {},
): Promise<TestServer> {
  const exePath = await ensurePocketBase();
  const dataDir = await mkdtemp(path.join(tmpdir(), "todo-ledger-pb-"));
  const args = pocketBaseArgs(dataDir);
  // 同一个参数给两次，后面的生效
  if (options.publicDir) args.push(`--publicDir=${options.publicDir}`);

  const run = (command: string[], extra: string[] = []) =>
    promisify(execFile)(exePath, [...command, ...args, ...extra]);
  // 建超级用户。这一步只跑 PocketBase 自己的迁移，仓库里的在 serve 启动时跑
  await run(["superuser", "upsert", SUPERUSER.email, SUPERUSER.password]);
  if (options.migrateUpTo !== undefined) {
    const migrations = await migrationsUpTo(options.migrateUpTo);
    // 同一个参数给两次，后面的生效
    await run(["migrate", "up"], [`--migrationsDir=${migrations}`]);
    await rm(migrations, { recursive: true, force: true });
  }
  await options.beforeServe?.(dataDir);

  const baseUrl = `http://127.0.0.1:${await freePort()}`;
  const server = spawn(
    exePath,
    ["serve", `--http=${new URL(baseUrl).host}`, ...args],
    { stdio: "ignore", env: { ...process.env, ...options.env } },
  );
  const stop = async () => {
    if (server.exitCode === null) {
      server.kill();
      await once(server, "exit");
    }
    await rm(dataDir, { recursive: true, force: true });
  };

  try {
    await waitUntilHealthy(baseUrl);

    const anonymous = createApi(baseUrl);
    const superuser = createApi(
      baseUrl,
      await login(anonymous, "_superusers", SUPERUSER),
    );
    await superuser("POST", "/api/collections/users/records", {
      ...USER,
      passwordConfirm: USER.password,
    });
    const user = createApi(baseUrl, await login(anonymous, "users", USER));

    return { url: baseUrl, dataDir, anonymous, user, superuser, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

/** 仓库里到 last 为止（含）的迁移，拷进一个临时目录。 */
async function migrationsUpTo(last: string): Promise<string> {
  const source = path.resolve(import.meta.dirname, "../../pb_migrations");
  const files = (await readdir(source)).filter((file) => file <= last);
  if (!files.includes(last)) throw new Error(`没有这个迁移：${last}`);
  const dir = await mkdtemp(path.join(tmpdir(), "todo-ledger-migrations-"));
  for (const file of files)
    await cp(path.join(source, file), path.join(dir, file));
  return dir;
}

function createApi(baseUrl: string, token?: string): Api {
  return async <T>(method: string, path: string, body?: unknown) => {
    const response = await fetch(baseUrl + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token === undefined ? {} : { Authorization: token }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return {
      status: response.status,
      body: (text === "" ? null : JSON.parse(text)) as T,
    };
  };
}

async function login(
  api: Api,
  collection: string,
  account: { email: string; password: string },
): Promise<string> {
  const { status, body } = await api<{ token: string }>(
    "POST",
    `/api/collections/${collection}/auth-with-password`,
    { identity: account.email, password: account.password },
  );
  if (status !== 200) throw new Error(`${collection} 登录失败：${status}`);
  return body.token;
}

/** 让系统分配一个空闲端口。 */
async function freePort(): Promise<number> {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  probe.close();
  await once(probe, "close");
  if (address === null || typeof address === "string") {
    throw new Error("拿不到空闲端口");
  }
  return address.port;
}

async function waitUntilHealthy(baseUrl: string): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${baseUrl}/api/health`)).ok) return;
    } catch {
      // 还没开始监听，稍后再试
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("PocketBase 在 15 秒内没有启动");
}
