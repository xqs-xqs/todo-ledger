import type { FormEvent } from "react";

import { DueDateField } from "@/components/due-date-field";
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
 * due（截止日期，v0.3）是后加的：以前存的草稿没有它，当作不设。
 */
interface Draft {
  id: string;
  title: string;
  date: string;
  due?: string;
}
const newDraft = (): Draft => ({
  id: newRecordId(),
  title: "",
  date: "",
  due: "",
});
const isDraft = (value: unknown): value is Draft =>
  hasStrings(value, ["id", "title", "date"]);

/**
 * 直接新建一条任务：默认今天，可以选今天及以后的日期；截止日期可以不设（v0.3）。
 * 离线时也能加，先存在本机（v0.2 M42）。
 */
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
  // 存着的截止日期已经过了（草稿放了好几天）就当作不设，不然一提交就被拒绝
  const due = draft.due !== undefined && draft.due >= today ? draft.due : "";
  const setDue = (value: string) =>
    setDraft((current) => ({ ...current, due: value }));
  const { add, submitting } = useSubmit();
  // 离线时加了还没传上的也占名额（v0.2 M42）
  const pending = pendingItems(useOutbox());
  const date = pickedDate || today;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const result = createTask(
      { id, title, date, due },
      { now: new Date(), settings, items: [...items, ...pending] },
    );
    // 失败时什么都不清，输入框里的内容留着，再点一次就是重试；
    // 离线时（或者没连上）先存在本机，等连上后自动上传（v0.2 M42），算加好了
    // 存上后的提示带“撤销”（v0.3 M53）：加到别的日子的写加到了哪天
    const outcome = await add(result, {
      message:
        date !== today
          ? copy.today.addedTo(formatShortDate(date, today))
          : undefined,
    });
    if (!outcome) return;
    setDraft(newDraft());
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
      {/* 窄屏上日期、截止、“添加”一行放不下时折行；排成一行的（周视图上面）不折 */}
      <div
        className={cn(
          "flex items-center gap-2",
          inline ? "shrink-0" : "flex-wrap",
        )}
      >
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
        <DueDateField value={due} onChange={setDue} min={today} />
        <Button type="submit" className="ml-auto" disabled={submitting}>
          {copy.today.add}
        </Button>
      </div>
    </form>
  );
}
