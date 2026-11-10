// 把 domain 动作的结果拼成一个 batch 提交：条目和操作记录要么都成功，要么都不成功。
import type PocketBase from "pocketbase";

import type { ItemUpdate, NewEvent, NewItem } from "../domain/types";

/** 一个动作要一起提交的写入，就是 domain 动作成功时返回的三组。 */
export interface Writes {
  creates: readonly NewItem[];
  updates: readonly ItemUpdate[];
  events: readonly NewEvent[];
}

type Body = Record<string, unknown>;

export type BatchStep =
  | { collection: "items" | "events"; method: "create"; body: Body }
  | { collection: "items"; method: "update"; id: string; body: Body };

/**
 * batch 里的请求顺序：先建条目，再改条目，最后写操作记录（记录要指向已经存在的条目）。
 * 更新的请求体是改动加上读到的 version，服务器拿它做乐观锁。
 */
export function batchSteps(writes: Writes): BatchStep[] {
  return [
    ...writes.creates.map((item): BatchStep => ({
      collection: "items",
      method: "create",
      body: { ...item },
    })),
    ...writes.updates.map((update): BatchStep => ({
      collection: "items",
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
