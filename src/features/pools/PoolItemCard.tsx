import { Ellipsis } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CheckButton } from "@/components/check-button";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { savedItem } from "@/data/writes";
import { completeTask, uncompleteTask } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";

import { PoolItemActions } from "./PoolItemActions";

interface Props {
  item: Item;
  settings: Settings;
}

/**
 * 池子里的一条：勾选完成（提示里可以撤销），标题、备注；有链接的标题点了在新窗口打开。
 * 右边“更多操作”：放弃。
 */
export function PoolItemCard({ item, settings }: Props) {
  const { run, busy } = useSubmit();
  const [actionsOpen, setActionsOpen] = useState(false);
  const ctx = () => ({ now: new Date(), settings });

  async function complete() {
    const result = completeTask(item, ctx());
    if (!(await run(result, { retry: () => void complete() }))) return;
    const update = result.ok ? result.updates[0] : undefined;
    if (!update) return;
    // 完成后这条就从池子里消失了，误勾只能从提示里撤销
    toast.success(copy.pools.completed, {
      action: {
        label: copy.pools.undo,
        onClick: () => void undo(savedItem(item, update)),
      },
    });
  }

  async function undo(done: Item) {
    await run(uncompleteTask(done, ctx()), { retry: () => void undo(done) });
  }

  return (
    <li className="bg-card text-card-foreground flex items-start gap-3 rounded-xl border p-3">
      <CheckButton
        checked={false}
        label={copy.pools.complete}
        disabled={busy}
        onClick={() => void complete()}
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        {item.url ? (
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="text-primary break-words hover:underline"
          >
            {item.title}
          </a>
        ) : (
          <p className="break-words">{item.title}</p>
        )}
        {item.note && (
          <p className="text-muted-foreground line-clamp-3 text-sm break-words whitespace-pre-wrap">
            {item.note}
          </p>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground -my-1.5 -mr-1.5"
        aria-label={copy.pools.more}
        title={copy.pools.more}
        onClick={() => setActionsOpen(true)}
      >
        <Ellipsis />
      </Button>
      {actionsOpen && (
        <PoolItemActions
          item={item}
          settings={settings}
          onClose={() => setActionsOpen(false)}
        />
      )}
    </li>
  );
}
