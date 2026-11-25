import type { FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import { newRecordId } from "@/data/ids";
import { pendingItems, useOutbox } from "@/data/outbox";
import type { DateString } from "@/domain/dates";
import { createTask } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import { useRestoredState } from "@/hooks/useRestoredState";
import { useSubmit } from "@/hooks/useSubmit";
import { hasStrings } from "@/lib/devicePrefs";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Props {
  today: DateString;
  settings: Settings;
  /** 用来数目标日期的名额 */
  items: readonly Item[];
  /** 排成一行（宽屏的周视图上面），平时标题和日期分两行 */
  inline?: boolean;
  className?: string;
}

/**
 * 写了一半的新任务，关掉程序再打开还在（存在本机）。date 是空字符串表示“今天”。
 * 提交前就定好的 id 也一起存着：重试时沿用，服务器不会存出两条，关掉再打开后重试也一样。
 */
const newDraft = () => ({ id: newRecordId(), title: "", date: "" });
const isDraft = (value: unknown) => hasStrings(value, ["id", "title", "date"]);

/** 直接新建一条任务：默认今天，可以选今天及以后的日期。离线时也能加，先存在本机（v0.2 M42）。 */
export function NewTaskForm({
  today,
  settings,
  items,
  inline = false,
  className,
}: Props) {
  const [draft, setDraft] = useRestoredState("draft:task", newDraft, isDraft);
  const { id, title } = draft;
  // 空字符串表示“今天”，跨过日界线后默认日期自己跟着变；存着的日子已经过了也算今天
  const pickedDate = draft.date > today ? draft.date : "";
  const setTitle = (value: string) =>
    setDraft((current) => ({ ...current, title: value }));
  const setPickedDate = (value: string) =>
    setDraft((current) => ({ ...current, date: value }));
  const { add, submitting } = useSubmit();
  // 离线时加了还没传上的也占名额（v0.2 M42）
  const pending = pendingItems(useOutbox());
  const date = pickedDate || today;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const result = createTask(
      { id, title, date },
      { now: new Date(), settings, items: [...items, ...pending] },
    );
    // 失败时什么都不清，输入框里的内容留着，再点一次就是重试；
    // 离线时（或者没连上）先存在本机，等连上后自动上传（v0.2 M42），算加好了
    const outcome = await add(result);
    if (!outcome) return;

    setDraft(newDraft());
    if (outcome === "saved" && date !== today) {
      toast.success(copy.today.addedTo(formatShortDate(date, today)));
    }
  }

  return (
    <form
      className={cn(
        "bg-card rounded-xl border",
        inline ? "flex items-center gap-2 p-2" : "space-y-2 p-3",
        className,
      )}
      onSubmit={(event) => void handleSubmit(event)}
    >
      <Input
        aria-label={copy.today.newTitle}
        placeholder={copy.today.newTitle}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <div className="flex items-center gap-2">
        <Input
          type="date"
          aria-label={copy.today.date}
          className="w-auto"
          min={today}
          required
          value={date}
          onChange={(event) =>
            setPickedDate(
              event.target.value === today ? "" : event.target.value,
            )
          }
        />
        <Button type="submit" className="ml-auto" disabled={submitting}>
          {copy.today.add}
        </Button>
      </div>
    </form>
  );
}
