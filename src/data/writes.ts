// 把 domain 动作的结果拼成一个 batch 提交：条目、周期事项和操作记录要么都成功，要么都不成功。
import type PocketBase from "pocketbase";

import type {
  Item,
  ItemUpdate,
  NewEvent,
  NewItem,
  NewRecurring,
  NewTag,
  Recurring,
  RecurringUpdate,
} from "../domain/types";

/**
 * 一个动作要一起提交的写入：domain 动作成功时返回的几组（周期事项的只有和它有关的动作才有），
 * 加上当场新建的标签。
 */
export interface Writes {
  creates: readonly NewItem[];
  updates: readonly ItemUpdate[];
  events: readonly NewEvent[];
  recurringCreates?: readonly NewRecurring[];
  recurringUpdates?: readonly RecurringUpdate[];
  tags?: readonly NewTag[];
}

type Body = Record<string, unknown>;

export type BatchStep =
  | {
      collection: "items" | "events" | "tags" | "recurring";
      method: "create";
      body: Body;
    }
  | {
      collection: "items" | "recurring";
      method: "update";
      id: string;
      body: Body;
    };

/**
 * batch 里的请求顺序：先建标签和周期事项，再改条目、建条目，再改周期事项，最后写操作记录
 * （记录要指向已经存在的条目和标签；条目要指向已经存在的周期事项）。
 * 改条目在建条目前面：拆分时原任务先关闭、让出名额，钩子数子任务那天的名额时才不会把它算进去。
 * 更新的请求体是改动加上读到的 version，服务器拿它做乐观锁（条目和周期事项都是）。
 */
export function batchSteps(writes: Writes): BatchStep[] {
  return [
    ...(writes.tags ?? []).map((tag): BatchStep => ({
      collection: "tags",
      method: "create",
      body: { ...tag },
    })),
    ...(writes.recurringCreates ?? []).map((recurring): BatchStep => ({
      collection: "recurring",
      method: "create",
      body: { ...recurring },
    })),
    ...writes.updates.map((update): BatchStep => ({
      collection: "items",
      method: "update",
      id: update.id,
      body: { ...update.changes, version: update.version },
    })),
    ...writes.creates.map((item): BatchStep => ({
      collection: "items",
      method: "create",
      body: { ...item },
    })),
    ...(writes.recurringUpdates ?? []).map((update): BatchStep => ({
      collection: "recurring",
      method: "update",
      id: update.id,
      body: { ...update.changes, version: update.version },
    })),
    ...writes.events.map((event): BatchStep => ({
      collection: "events",
      method: "create",
      body: { ...event },
    })),
  ];
}

/** 一次提交。失败时抛 PocketBase 的 ClientResponseError，用 classifyError 判断原因。 */
export async function submitWrites(
  pb: PocketBase,
  writes: Writes,
): Promise<void> {
  const batch = pb.createBatch();
  for (const step of batchSteps(writes)) {
    const target = batch.collection(step.collection);
    if (step.method === "create") target.create(step.body);
    else target.update(step.id, step.body);
  }
  await batch.send();
}

/** batch 一次最多几个请求（迁移 1794312002 里开的） */
export const MAX_BATCH_REQUESTS = 50;

/**
 * 排顺序（只改 rank）的写入，按 batch 的上限分成几批。整列重新编号时可能超过一个 batch：
 * 排顺序不是处理动作，没有操作记录要和它一起成功，所以可以分批；中途失败了顺序乱一点，再排一次就好。
 */
export function reorderBatches(updates: readonly ItemUpdate[]): Writes[] {
  const batches: Writes[] = [];
  for (let start = 0; start < updates.length; start += MAX_BATCH_REQUESTS) {
    batches.push({
      creates: [],
      updates: updates.slice(start, start + MAX_BATCH_REQUESTS),
      events: [],
    });
  }
  return batches;
}

/**
 * 提交成功后这条在服务器上的样子：改动生效，版本号由钩子 +1。
 * 紧接着撤销时用它，不用再读一次（补做里完成的任务不在今天的列表里）。
 */
export function savedItem<T extends Item>(item: T, update: ItemUpdate): T {
  return { ...item, ...update.changes, version: update.version + 1 };
}

/**
 * 周期事项的 savedItem：提交成功后，这次改到的那几个周期事项改动生效、版本号 +1，其余不动。
 * 完成周期事项的那一期会把它推到下一期、版本号 +1，紧接着撤销时要拿这一份，拿完成前的会版本冲突。
 */
export function savedRecurring(
  list: readonly Recurring[],
  updates: readonly RecurringUpdate[],
): Recurring[] {
  return list.map((entry) => {
    const update = updates.find((candidate) => candidate.id === entry.id);
    return update
      ? { ...entry, ...update.changes, version: update.version + 1 }
      : entry;
  });
}
