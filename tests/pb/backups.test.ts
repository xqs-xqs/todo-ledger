// pb_hooks/backups.pb.js：定时备份每 10 分钟触发，一天只做一次；做完拷到备份文件夹（L2）。
// 定时备份用 PocketBase 的 crons 接口手动触发，它在后台跑：做了的等文件出现，跳过的等一会儿再看。
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { startPocketBase, type TestServer } from "./server.ts";

/** scripts/local-layout.ts 的 BACKUP_DIR_ENV */
const BACKUP_DIR_ENV = "TODO_LEDGER_BACKUP_DIR";
/**
 * 东八区：“今天”按机器的时区算。前两条放的假备份在东八区是今天 0 点过一秒、昨天 24 点差一秒，
 * 换成 UTC 都是前一天下午：东八区 8 点以后第一条分得出按哪个时区算，8 点以前第二条分得出。
 * Windows 上 Go 不认 TZ 环境变量，用的是系统时区（开发机就是东八区）。
 */
const TZ = "Asia/Shanghai";
const TZ_OFFSET_MS = 8 * 3600_000;
const HOUR_MS = 3600_000;

// 每条都要等后台的定时任务跑完，比默认的 5 秒长
vi.setConfig({ testTimeout: 30_000 });

let pb: TestServer;
let backupDir: string;
beforeAll(async () => {
  backupDir = await mkdtemp(path.join(tmpdir(), "todo-ledger-backup-dir-"));
  pb = await startPocketBase({ env: { [BACKUP_DIR_ENV]: backupDir, TZ } });
});
afterAll(async () => {
  await pb.stop();
  await rm(backupDir, { recursive: true, force: true });
});

/** 定时备份的文件名，时间是 UTC，和 PocketBase 起的一样 */
const autoName = (time: number) =>
  `@auto_pb_backup_test_${new Date(time)
    .toISOString()
    .replace(/\D/g, "")
    .slice(0, 14)}.zip`;
/** 东八区今天 0 点（UTC 的时间点） */
const startOfLocalToday = () => {
  const local = Date.now() + TZ_OFFSET_MS;
  return local - (local % (24 * HOUR_MS)) - TZ_OFFSET_MS;
};

const backups = async () =>
  (await pb.superuser<{ key: string; size: number }[]>("GET", "/api/backups"))
    .body;
const autoBackups = async () =>
  (await backups())
    .map(({ key }) => key)
    .filter((key) => key.startsWith("@auto"));
const runAutoBackup = async () =>
  expect(
    (await pb.superuser("POST", "/api/crons/__pbAutoBackup__")).status,
  ).toBe(204);
/** 往后台的备份目录里放一个假的备份 */
const plant = (name: string) =>
  writeFile(path.join(pb.dataDir, "backups", name), "fake");

async function waitFor<T>(read: () => Promise<T>, done: (value: T) => boolean) {
  const deadline = Date.now() + 15_000;
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() > deadline)
      throw new Error(`等不到：${JSON.stringify(value)}`);
    await sleep(100);
  }
}

test("今天（按机器的时区）已经有定时备份：这次跳过", async () => {
  await pb.superuser("POST", "/api/backups", { name: "seed.zip" }); // 建出备份目录
  const today = autoName(startOfLocalToday() + 1000);
  await plant(today);

  await runAutoBackup();
  await sleep(1500);

  expect(await autoBackups()).toEqual([today]);
});

test("今天还没有定时备份：做一份，拷到备份文件夹", async () => {
  await rm(path.join(pb.dataDir, "backups", (await autoBackups())[0]!));
  const yesterday = autoName(startOfLocalToday() - 1000);
  await plant(yesterday);

  await runAutoBackup();
  const created = await waitFor(autoBackups, (keys) => keys.length === 2);
  const name = created.find((key) => key !== yesterday)!;

  const copied = await waitFor(
    () => readdir(backupDir),
    (names) => names.includes(name),
  );
  expect(copied.filter((file) => file.endsWith(".partial"))).toEqual([]);
  const size = (await backups()).find(({ key }) => key === name)!.size;
  expect((await stat(path.join(backupDir, name))).size).toBe(size);
});

test("后台手动做的备份也拷一份", async () => {
  expect(
    (await pb.superuser("POST", "/api/backups", { name: "manual_1.zip" }))
      .status,
  ).toBe(204);

  expect(await readdir(backupDir)).toContain("manual_1.zip");
});

test("备份文件夹里的定时备份只留最近 cronMaxKeep 份，别的文件不动", async () => {
  // 让今天再做一次：删掉今天那份。备份文件夹里换成三份旧的
  for (const key of await autoBackups()) {
    await pb.superuser("DELETE", `/api/backups/${encodeURIComponent(key)}`);
  }
  for (const name of await readdir(backupDir)) {
    if (name.startsWith("@auto")) await rm(path.join(backupDir, name));
  }
  await pb.superuser("PATCH", "/api/settings", { backups: { cronMaxKeep: 2 } });
  const old = [3, 2, 1].map((days) =>
    autoName(Date.now() - days * 24 * HOUR_MS),
  );
  for (const name of old) await writeFile(path.join(backupDir, name), "old");
  await writeFile(path.join(backupDir, "notes.txt"), "别删我");

  await runAutoBackup();
  const after = await waitFor(
    () => readdir(backupDir),
    (names) =>
      names.some((name) => name.startsWith("@auto") && !old.includes(name)),
  );

  const created = after.find(
    (name) => name.startsWith("@auto") && !old.includes(name),
  )!;
  expect(after.filter((name) => name.startsWith("@auto")).sort()).toEqual(
    [old[2], created].sort(),
  );
  expect(after).toEqual(expect.arrayContaining(["notes.txt", "manual_1.zip"]));
});

test("备份文件夹写不进去：备份照样成功", async () => {
  const blocker = path.join(backupDir, "not-a-folder");
  await writeFile(blocker, "");
  const broken = await startPocketBase({
    env: { [BACKUP_DIR_ENV]: path.join(blocker, "sub") },
  });
  try {
    expect(
      (await broken.superuser("POST", "/api/backups", { name: "ok.zip" }))
        .status,
    ).toBe(204);
    const { body } = await broken.superuser<{ key: string }[]>(
      "GET",
      "/api/backups",
    );
    expect(body.map(({ key }) => key)).toEqual(["ok.zip"]);
  } finally {
    await broken.stop();
  }
});
