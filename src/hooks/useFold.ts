// 长内容折叠（v0.4 1.2）一张卡片的状态：展开没有、哪一块超过了行数。界面在 src/components/fold.tsx。
import { useCallback, useState, useSyncExternalStore } from "react";

import { readExpanded, writeExpanded } from "@/lib/expanded";

// 展开了哪些：读一次放在内存里，改了通知所有卡片（搜索里和列表里可能是同一条）
let expandedIds: Set<string> | null = null;
const listeners = new Set<() => void>();

function expandedSet(): Set<string> {
  expandedIds ??= new Set(readExpanded());
  return expandedIds;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setExpanded(id: string, expanded: boolean) {
  const ids = new Set(expandedSet());
  if (expanded) ids.add(id);
  else ids.delete(id);
  expandedIds = ids;
  writeExpanded(id, expanded);
  for (const listener of listeners) listener();
}

export interface FoldState {
  expanded: boolean;
  /** 有一块超过了行数：显示“展开 / 收起” */
  overflowing: boolean;
  toggle: () => void;
  /** 每一块（标题、备注）量出来超没超，报给这里 */
  report: (part: string, overflowing: boolean) => void;
}

/** 一张卡片的折叠状态：id 是条目的 id。 */
export function useFold(id: string): FoldState {
  const expanded = useSyncExternalStore(
    subscribe,
    () => expandedSet().has(id),
    () => false,
  );
  const [parts, setParts] = useState<Record<string, boolean>>({});
  const report = useCallback((part: string, value: boolean) => {
    setParts((current) =>
      current[part] === value ? current : { ...current, [part]: value },
    );
  }, []);
  return {
    expanded,
    overflowing: Object.values(parts).some(Boolean),
    toggle: () => setExpanded(id, !expanded),
    report,
  };
}
