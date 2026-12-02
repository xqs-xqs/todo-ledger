// 离线新增的待传队列（v0.2 M42）：离线时新建的任务、往池子里加的条目先存在本机，连上服务器后按顺序补传。
// - 存的是 domain 算好的那一次写入（新条目 + 新建的操作记录），id 在加的时候就定了：
//   补传时服务器说 id 已存在（上一次其实存上了、或者别的标签页先传了），就算传上了，不会存出两条。
//   条目的入池时间、操作记录的时间都是加的那一刻，不是补传的时候。
// - 只收“只新建、不改已有条目”的写入：新建不会和别处的修改冲突，改已有条目要版本号，离线做不了。
// - 补传被服务器拦下（那天满了、池子满了）的留在队列里，标上原因，由人决定重试还是丢掉；没连上就停下，下次连上再传。
// 存在 localStorage，和快照不同，退出登录时不清：里面是还没存上的输入。
import { useSyncExternalStore } from "react";

import type { Item, NewItem } from "../domain/types";
import { PREF_PREFIX } from "../lib/devicePrefs";
import type { Failure } from "./errors";
import type { Writes } from "./writes";

/** 补传被拦下的原因：那天满了、池子满了，或者别的（带服务器的说明） */
export type OutboxFailure =
  | { kind: "day_full" }
  | { kind: "pool_full" }
  | { kind: "unknown"; message: string };

export interface OutboxEntry {
  /** 新条目的 id，也用来认这一条 */
  id: string;
  writes: Writes;
  /** 加的时间（毫秒） */
  addedAt: number;
  /** 补传被拦下时的原因；没有就是还在等 */
  failure?: OutboxFailure;
}

/** 这一次写入能不能进队列：只新建一条条目，不改已有的、不建标签和周期事项。 */
export function canQueue(writes: Writes): boolean {
  return (
    writes.creates.length === 1 &&
    writes.updates.length === 0 &&
    (writes.tags ?? []).length === 0 &&
    (writes.recurringCreates ?? []).length === 0 &&
    (writes.recurringUpdates ?? []).length === 0
  );
}

/** 队列里这一条要建的条目。 */
export function entryItem(entry: OutboxEntry): NewItem {
  const item = entry.writes.creates[0];
  if (!item) throw new Error("待传队列里的一条没有新条目");
  return item;
}

/**
 * 补传一条之后怎么办：传上了（或者其实早就存上了）就从队列里拿掉；没连上、登录失效就停下，留着下次再传；
 * 被服务器拦下就标上原因留着，接着传下一条。
 */
export function afterUpload(
  failure: Failure | null,
): "remove" | "stop" | { fail: OutboxFailure } {
  if (failure === null) return "remove";
  switch (failure.kind) {
    case "already_saved":
      return "remove";
    case "network":
    case "auth":
      return "stop";
    case "day_full":
    case "pool_full":
      return { fail: { kind: failure.kind } };
    case "unknown":
      return { fail: failure };
    // 新建不该碰上这两种；碰上了也不重试，交给人看
    case "stale":
    case "recurring_active":
      return { fail: { kind: "unknown", message: failure.kind } };
  }
}

/**
 * 还在等着传的几条，当成已有的条目：离线时接着加，数每天的名额、池子的名额、排顺序时要算上它们，
 * 不然本机看着还有空，补传时才被拦下。被拦下的不算：它们不会存上。
 */
export function pendingItems(entries: readonly OutboxEntry[]): Item[] {
  return entries
    .filter((entry) => !entry.failure)
    .map((entry) => {
      const item = entryItem(entry);
      return {
        note: "",
        url: "",
        platform: "",
        pooled_at: "",
        renew_count: 0,
        renewed_date: "",
        due_date: "",
        done_date: "",
        target_count: 0,
        done_count: 0,
        reschedule_count: 0,
        return_count: 0,
        defer_streak: 0,
        parent: "",
        recurring: "",
        version: 0,
        ...item,
      };
    });
}

export interface UploadResult {
  uploaded: number;
  /** 为什么停下：没连上、登录失效；都传完了（或剩下的都被拦下了）是 null */
  stoppedBy: Failure | null;
}

/** 存在 localStorage 的哪个键（别的标签页改了它时要重读，见 useOutboxUpload） */
export const OUTBOX_KEY = `${PREF_PREFIX}outbox`;

type QueueStorage = Pick<Storage, "getItem" | "setItem">;

function isEntry(value: unknown): value is OutboxEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<OutboxEntry>;
  return (
    typeof entry.id === "string" &&
    typeof entry.addedAt === "number" &&
    typeof entry.writes === "object" &&
    entry.writes !== null &&
    Array.isArray(entry.writes.creates) &&
    Array.isArray(entry.writes.events)
  );
}

/** 队列本身：读写本机存储，变了通知界面。测试时换成内存里的存储。 */
export function createOutbox(storage: () => QueueStorage) {
  const listeners = new Set<() => void>();
  let cache: OutboxEntry[] | null = null;

  function read(): OutboxEntry[] {
    if (cache) return cache;
    try {
      const value: unknown = JSON.parse(storage().getItem(OUTBOX_KEY) ?? "[]");
      cache = Array.isArray(value) ? value.filter(isEntry) : [];
    } catch {
      cache = [];
    }
    return cache;
  }

  function write(entries: OutboxEntry[]) {
    cache = entries;
    try {
      storage().setItem(OUTBOX_KEY, JSON.stringify(entries));
    } catch {
      // 存不上就只在这次打开时有效；关掉前连上了照样会传
    }
    for (const listener of listeners) listener();
  }

  /** 进队列；同一个 id 已经在里面就不重复加。 */
  function add(writes: Writes, addedAt: number): void {
    if (!canQueue(writes)) throw new Error("只有单纯的新建能进待传队列");
    const id = writes.creates[0]?.id ?? "";
    if (read().some((entry) => entry.id === id)) return;
    write([...read(), { id, writes, addedAt }]);
  }

  function remove(id: string): void {
    write(read().filter((entry) => entry.id !== id));
  }

  function setFailure(id: string, failure: OutboxFailure | undefined): void {
    write(
      read().map((entry) =>
        entry.id !== id
          ? entry
          : {
              id: entry.id,
              writes: entry.writes,
              addedAt: entry.addedAt,
              ...(failure && { failure }),
            },
      ),
    );
  }

  /** 正在传的那一轮；同一个页面里同时只传一轮，再要传时等它 */
  let running: Promise<UploadResult> | null = null;

  /**
   * 按加的先后补传还在等的那些（被拦下的不碰），传的过程中新加的也接着传。
   * 返回传上了几条、为什么停下（没连上、登录失效；传完了是 null）。
   * submit 失败时抛错，由 classify 判断原因。两个页面同时传也不会重复：后到的会被告知 id 已存在。
   */
  function upload(
    submit: (writes: Writes) => Promise<void>,
    classify: (error: unknown) => Failure,
  ): Promise<UploadResult> {
    running ??= run(submit, classify).finally(() => {
      running = null;
    });
    return running;
  }

  async function run(
    submit: (writes: Writes) => Promise<void>,
    classify: (error: unknown) => Failure,
  ): Promise<UploadResult> {
    let uploaded = 0;
    const tried = new Set<string>();
    for (;;) {
      const entry = read().find(
        (entry) => !entry.failure && !tried.has(entry.id),
      );
      if (!entry) return { uploaded, stoppedBy: null };
      tried.add(entry.id);
      let failure: Failure | null = null;
      try {
        await submit(entry.writes);
      } catch (error) {
        failure = classify(error);
      }
      const next = afterUpload(failure);
      if (next === "stop") return { uploaded, stoppedBy: failure };
      if (next === "remove") {
        remove(entry.id);
        uploaded += 1;
      } else {
        setFailure(entry.id, next.fail);
      }
    }
  }

  /** 别的标签页改了队列：下次读时重新从存储里读 */
  function reload(): void {
    cache = null;
    for (const listener of listeners) listener();
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }

  return { read, add, remove, setFailure, upload, reload, subscribe };
}

export const outbox = createOutbox(() => localStorage);

/** 待传队列，变了界面跟着变。 */
export function useOutbox(): readonly OutboxEntry[] {
  return useSyncExternalStore(outbox.subscribe, outbox.read, () => EMPTY);
}

const EMPTY: readonly OutboxEntry[] = [];
