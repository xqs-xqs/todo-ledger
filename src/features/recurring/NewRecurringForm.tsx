import type { FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { newRecordId, unusedId } from "@/data/ids";
import { useRecurring } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { createRecurring } from "@/domain/recurring";
import type { Settings } from "@/domain/types";
import { useRestoredState } from "@/hooks/useRestoredState";
import { reportRejection, useSubmit } from "@/hooks/useSubmit";
import { hasStrings } from "@/lib/devicePrefs";

import { RecurringFields } from "./RecurringFields";
import {
  draftInput,
  emptyDraft,
  isRecurringDraft,
  type RecurringDraft,
} from "./draft";

interface Props {
  today: DateString;
  settings: Settings;
  /** 写了一半的内容存在本机的哪个键下 */
  draftKey: string;
  /** 加好了：看板里的添加框收起来（v0.5 1.2） */
  onAdded?: () => void;
}

type Draft = RecurringDraft & { id: string };

/** 写了一半的连同提交前定好的 id 一起存着，关掉再打开后重试，服务器不会存出两条。 */
const isDraft = (value: unknown): value is Draft =>
  isRecurringDraft(value) && hasStrings(value, ["id"]);

/** 新建一条周期事项。加完表单清空，提前天数回到设置里的默认值。 */
export function NewRecurringForm({
  today,
  settings,
  draftKey,
  onAdded,
}: Props) {
  const fresh = (): Draft => ({
    id: newRecordId(),
    ...emptyDraft(settings.recurring_remind_days),
  });
  const [draft, setDraft] = useRestoredState(draftKey, fresh, isDraft);
  const { run, busy } = useSubmit();
  const recurring = useRecurring();

  // 旧草稿的 id 已经被存上的那条用了就换新的（存回草稿）；重试时传进来，沿用同一个
  async function handleSubmit(
    event?: FormEvent,
    id = unusedId(draft.id, recurring.data ?? []),
  ) {
    event?.preventDefault();
    const input = draftInput(draft, today);
    if (typeof input === "string") {
      reportRejection(input);
      return;
    }
    if (id !== draft.id) setDraft((current) => ({ ...current, id }));
    const result = createRecurring(
      { ...input, id },
      { now: new Date(), settings },
    );
    const saved = await run(result, {
      retry: () => void handleSubmit(undefined, id),
    });
    if (saved) {
      toast.success(copy.recurring.form.added(input.name.trim()));
      setDraft(fresh());
      onAdded?.();
    }
  }

  return (
    <form
      className="bg-card space-y-2 rounded-xl border p-3"
      onSubmit={(event) => void handleSubmit(event)}
    >
      <RecurringFields
        draft={draft}
        onChange={(change) =>
          setDraft((current) => ({ ...current, ...change }))
        }
        today={today}
      />
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {copy.recurring.form.add}
        </Button>
      </div>
    </form>
  );
}
