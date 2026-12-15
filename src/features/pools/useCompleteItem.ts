import { toast } from "sonner";

import { copy } from "@/copy";
import { savedItem } from "@/data/writes";
import { completeTask, uncompleteTask } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";

/**
 * 完成池子里的一条，提示里可以撤销。完成后它就从池子里消失了，
 * 池子里完成的也不在今天的“已完成”里，误点只能从这个提示里撤销。
 */
export function useCompleteItem(
  settings: Settings,
  notify?: (undo: () => void, label: string) => void,
) {
  const { run, busy } = useSubmit();
  const ctx = () => ({ now: new Date(), settings });

  async function complete(item: Item) {
    const result = completeTask(item, ctx());
    if (!(await run(result, { retry: () => void complete(item) }))) return;
    const update = result.ok ? result.updates[0] : undefined;
    if (!update) return;
    const revert = () => void undo(savedItem(item, update));
    if (notify) return notify(revert, copy.pools.completed);
    toast.success(copy.pools.completed, {
      action: {
        label: copy.pools.undo,
        onClick: revert,
      },
    });
  }

  async function undo(done: Item) {
    await run(uncompleteTask(done, ctx()), { retry: () => void undo(done) });
  }

  return { complete, busy };
}
