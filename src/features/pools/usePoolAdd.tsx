import { useState } from "react";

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
 * 失败时输入不清空（onAdded 只在存上后调用）。
 */
export function usePoolAdd({ settings, items, onAdded }: Options) {
  const { run, busy } = useSubmit();
  const [full, setFull] = useState<NewPoolItem | null>(null);
  const ctx = () => ({ now: new Date(), settings, items });

  async function add(input: NewPoolItem) {
    const result = addToPool(input, ctx());
    if (!result.ok && result.reason === "pool_full") {
      setFull(input);
      return;
    }
    if (await run(result, { retry: () => void add(input) })) onAdded(input);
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

  return { add, busy, dialog };
}
