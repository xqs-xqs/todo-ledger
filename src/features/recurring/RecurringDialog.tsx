import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import { activeInstance, editRecurring, setStopped } from "@/domain/recurring";
import type { Item, Recurring, Settings } from "@/domain/types";
import { DeleteRecurringButton } from "@/features/deletion/DeleteRecurringButton";
import { reportRejection, useSubmit } from "@/hooks/useSubmit";

import { RecurringFields } from "./RecurringFields";
import { draftInput, draftOf, type RecurringDraft } from "./draft";

interface Props {
  recurring: Recurring;
  today: DateString;
  settings: Settings;
  /** 日程里还没处理的任务：这一期在不在日程里（在的话到期日不能改）；还没取到时不能保存 */
  scheduleItems: readonly Item[] | undefined;
  onClose: () => void;
}

/**
 * 编辑一条周期事项，下面是停用 / 恢复和删除（v0.3 M54，点两次确认）。只提交改了的字段；失败时对话框不关，改到一半的留着。
 * 和别的对话框一样，关掉再打开不恢复。
 */
export function RecurringDialog({
  recurring,
  today,
  settings,
  scheduleItems,
  onClose,
}: Props) {
  const [draft, setDraft] = useState<RecurringDraft>(() => draftOf(recurring));
  const { run, busy } = useSubmit();
  const items = scheduleItems ?? [];
  const ctx = () => ({ now: new Date(), settings, items });
  const locked = activeInstance(recurring, items) !== undefined;

  async function save() {
    const input = draftInput(draft, today);
    if (typeof input === "string") {
      reportRejection(input);
      return;
    }
    const result = editRecurring(recurring, input, ctx());
    if (result.ok && result.recurringUpdates?.[0]?.changes) {
      const changes = result.recurringUpdates[0].changes;
      if (Object.keys(changes).length === 0) {
        onClose();
        return;
      }
    }
    if (await run(result, { retry: () => void save() })) onClose();
  }

  async function toggleStopped() {
    const stopped = !recurring.stopped;
    const saved = await run(setStopped(recurring, stopped, ctx()), {
      retry: () => void toggleStopped(),
    });
    if (!saved) return;
    toast.success(
      (stopped ? copy.recurring.stopped : copy.recurring.resumed)(
        recurring.name,
      ),
    );
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug break-words">
            {copy.recurring.edit}
          </DialogTitle>
          <DialogDescription className="break-words">
            {recurring.name}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <RecurringFields
            draft={draft}
            onChange={(change) =>
              setDraft((current) => ({ ...current, ...change }))
            }
            today={today}
            nextDueLocked={locked}
          />
          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={busy || scheduleItems === undefined}
            >
              {copy.recurring.save}
            </Button>
          </div>
        </form>
        <div className="space-y-1 border-t pt-3">
          <Button
            variant="secondary"
            className="w-full"
            disabled={busy}
            onClick={() => void toggleStopped()}
          >
            {recurring.stopped ? copy.recurring.resume : copy.recurring.stop}
          </Button>
          {!recurring.stopped && (
            <p className="text-muted-foreground text-xs">
              {copy.recurring.stopHint}
            </p>
          )}
        </div>
        {/* 停用的也能删 */}
        <DeleteRecurringButton
          recurring={recurring}
          hint={copy.deletion.recurring.hint}
          onDeleted={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
