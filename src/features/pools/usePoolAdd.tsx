import { useState } from "react";
import { toast } from "sonner";

import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import { pendingItems, useOutbox } from "@/data/outbox";
import {
  addToPool,
  evictItem,
  type Eviction,
  type NewPoolItem,
} from "@/domain/pools";
import type { Item, NewTag, Settings } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";

import { PoolFullDialog } from "./PoolFullDialog";

interface Options {
  settings: Settings;
  /** 池子里的条目，用来数名额 */
  items: readonly Item[];
  /** 存上了：清空输入。带着存上的那份，输入框在提交期间又被改过时用得上 */
  onAdded: (input: NewPoolItem) => void;
}

/**
 * 新建一条进池子。池子满了就弹出最旧的几条，选一条完成或放弃，和新的一起提交。
 * 超出上限不止一条时，这次只腾出选中的那条，对话框留着，接着腾。
 * 失败时输入不清空（onAdded 只在存上、或者进了待传队列后调用）。
 * 离线时也能加（v0.2 M42）：先存在本机，连上后自动上传；池子满了的离线时加不了（腾名额是修改）。
 */
export function usePoolAdd({ settings, items, onAdded }: Options) {
  const { run, add: submitAdd, busy, submitting } = useSubmit();
  const offline = useOffline();
  // 离线时加了还没传上的也占名额（v0.2 M42）
  const pending = pendingItems(useOutbox());
  const [full, setFull] = useState<NewPoolItem | null>(null);
  const ctx = () => ({ now: new Date(), settings, items });

  async function add(input: NewPoolItem) {
    const result = addToPool(input, {
      ...ctx(),
      items: [...items, ...pending],
    });
    if (!result.ok && result.reason === "pool_full") {
      // 腾名额要完成或放弃一条已有的，离线做不了：输入留着，连上后再加
      if (offline) toast.warning(copy.outbox.poolFullOffline);
      else setFull(input);
      return;
    }
    // 离线时（或者没连上）先存在本机，连上后自动上传，也算加好了
    // 存上后的提示带“撤销”（v0.3 M53）。池满时一进一出的不带：撤销只删得掉新加的这条，腾出去的那条回不来
    const outcome = await submitAdd(result, {
      retry: () => void add(input),
      message: copy.deletion.addedToPool(copy.pools.names[input.pool]),
    });
    if (outcome) onAdded(input);
  }

  async function addWithEviction(
    input: NewPoolItem,
    evict: Eviction,
    tags: NewTag[],
  ) {
    const result = addToPool(input, ctx(), evict);
    if (!result.ok && result.reason === "pool_full") {
      await run(evictItem(evict, ctx()), { tags });
      return;
    }
    const retry = () => void addWithEviction(input, evict, tags);
    if (await run(result, { tags, retry })) {
      setFull(null);
      onAdded(input);
    }
  }

  const dialog = full && (
    <PoolFullDialog
      pool={full.pool}
      items={items}
      settings={settings}
      busy={busy}
      onEvict={(evict, tags) => addWithEviction(full, evict, tags)}
      onClose={() => setFull(null)}
    />
  );

  /** busy 只算正在提交：离线时照样能加 */
  return { add, busy: submitting, dialog };
}
