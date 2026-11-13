import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import { newRecordId } from "@/data/ids";
import type { DateString } from "@/domain/dates";
import { createTask } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";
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

/** 直接新建一条任务：默认今天，可以选今天及以后的日期。 */
export function NewTaskForm({
  today,
  settings,
  items,
  inline = false,
  className,
}: Props) {
  const [title, setTitle] = useState("");
  // 空字符串表示“今天”，跨过日界线后默认日期自己跟着变
  const [pickedDate, setPickedDate] = useState("");
  // 提交前就定好 id，重试时沿用，服务器不会存出两条
  const [id, setId] = useState(() => newRecordId());
  const { run, busy } = useSubmit();
  const date = pickedDate || today;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const result = createTask(
      { id, title, date },
      { now: new Date(), settings, items },
    );
    // 失败时什么都不清，输入框里的内容留着，再点一次就是重试
    if (!(await run(result))) return;

    setTitle("");
    setPickedDate("");
    setId(newRecordId());
    if (date !== today) {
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
        <Button type="submit" className="ml-auto" disabled={busy}>
          {copy.today.add}
        </Button>
      </div>
    </form>
  );
}
