import { useState } from "react";

import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { oldestInPool, type Eviction } from "@/domain/pools";
import type { Item, NewTag, Pool, Settings } from "@/domain/types";
import { ReasonPicker } from "@/features/today/ReasonPicker";
import { reasonOf } from "@/features/today/reasonDraft";

interface Props {
  pool: Pool;
  /** 池子里的条目 */
  items: readonly Item[];
  settings: Settings;
  busy: boolean;
  /** 选好了腾出哪一条。放弃时当场新建的标签由 tags 带出，和动作一起提交 */
  onEvict: (evict: Eviction, tags: NewTag[]) => Promise<void>;
  /** 在对话框里的某一步时，列表下面放一个“返回”回到上一步；选放弃标签时由这里自己管返回 */
  onBack?: () => void;
}

/**
 * 池满时一进一出：列出池子里最旧的几条（条数是设置里的 pool_full_list_size），
 * 当场完成一条，或者交代原因放弃一条。
 */
export function EvictPicker({
  pool,
  items,
  settings,
  busy,
  onEvict,
  onBack,
}: Props) {
  const [abandoning, setAbandoning] = useState<Item | null>(null);

  if (abandoning) {
    return (
      <div className="space-y-3">
        <div className="space-y-0.5">
          <p className="font-medium">{copy.tags.prompts.abandon}</p>
          <p className="text-muted-foreground text-sm break-words">
            {abandoning.title}
          </p>
        </div>
        <ReasonPicker
          action="abandon"
          busy={busy}
          onConfirm={(draft) =>
            void onEvict(
              { item: abandoning, action: "abandon", ...reasonOf(draft) },
              draft.creates,
            ).then(() => setAbandoning(null))
          }
        />
        <Button variant="ghost" size="sm" onClick={() => setAbandoning(null)}>
          {copy.tags.back}
        </Button>
      </div>
    );
  }

  const oldest = oldestInPool(items, pool, settings.pool_full_list_size);
  const back = onBack && (
    <Button variant="ghost" size="sm" onClick={onBack}>
      {copy.tags.back}
    </Button>
  );
  if (oldest.length === 0) {
    return (
      <div className="space-y-3">
        <p className="text-muted-foreground text-sm">
          {copy.pools.full.nothing}
        </p>
        {back}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {oldest.map((item) => (
          <li
            key={item.id}
            className="flex items-center gap-2 rounded-lg border p-2"
          >
            <span className="line-clamp-2 min-w-0 flex-1 text-sm break-words">
              {item.title}
            </span>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => void onEvict({ item, action: "complete" }, [])}
            >
              {copy.pools.full.complete}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="text-destructive"
              disabled={busy}
              onClick={() => setAbandoning(item)}
            >
              {copy.pools.full.abandon}
            </Button>
          </li>
        ))}
      </ul>
      {back}
    </div>
  );
}
