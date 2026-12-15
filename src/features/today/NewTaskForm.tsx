import { NotebookPen, Ellipsis, X, CornerDownLeft } from "lucide-react";
import type { FormEvent } from "react";

import { DatePicker } from "@/components/date-picker";
import { DueDateField } from "@/components/due-date-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { copy } from "@/copy";
import { newRecordId } from "@/data/ids";
import { pendingItems, useOutbox } from "@/data/outbox";
import { addDays, type DateString } from "@/domain/dates";
import { countOnDay, createTask } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import { LinkField } from "@/features/pools/LinkField";
import { useRestoredState } from "@/hooks/useRestoredState";
import { useSubmit } from "@/hooks/useSubmit";
import { hasStrings } from "@/lib/devicePrefs";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Props {
  initialDate?: string;
  seededTitle?: string;
  onSeedChange?: (value: string) => void;
  onAdded?: () => void;
  compact?: { cancel: () => void; details: () => void; dates?: boolean };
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
 * due（截止日期，v0.3）、more / note / target（展开的备注和目标数，v0.4）、url（链接，v0.5）是后加的：
 * 以前存的草稿没有它们，当作不设、没展开。
 */
interface Draft {
  id: string;
  title: string;
  date: string;
  due?: string;
  /** 展开了“备注和目标数” */
  more?: boolean;
  note?: string;
  /** 链接（v0.5 1.4），和备注一起展开 */
  url?: string;
  /** 目标数输入框里的字，空的是不设 */
  target?: string;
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
 * “添加”左边的按钮展开备注和目标数（v0.4），v0.5 起还有链接（能粘分享文字，标题空着时预填）；
 * 不展开时和原来一样；加完收起来。
 * 离线时也能加，先存在本机（v0.2 M42）。
 */
export function NewTaskForm({
  initialDate,
  seededTitle,
  onSeedChange,
  onAdded,
  compact,
  today,
  settings,
  items,
  inline = false,
  className,
}: Props) {
  const draftKey = initialDate ? "draft:task:" + initialDate : "draft:task";
  const [draft, setDraft] = useRestoredState(
    seededTitle === undefined ? draftKey : "detail:" + draftKey,
    () => ({ ...newDraft(), title: seededTitle ?? "" }),
    isDraft,
  );
  const { id } = draft;
  const title = seededTitle ?? draft.title;
  // 空字符串表示“今天”，跨过日界线后默认日期自己跟着变；存着的日子已经过了也算今天
  const pickedDate =
    draft.date > today || (initialDate && draft.date === today)
      ? draft.date
      : initialDate && initialDate > today
        ? initialDate
        : "";
  const setTitle = (value: string) => {
    onSeedChange?.(value);
    setDraft((current) => ({ ...current, title: value, date: pickedDate }));
  };
  const setPickedDate = (value: string) =>
    setDraft((current) => ({ ...current, date: value }));
  // 存着的截止日期已经过了（草稿放了好几天）就当作不设，不然一提交就被拒绝
  const due = draft.due !== undefined && draft.due >= today ? draft.due : "";
  const setDue = (value: string) =>
    setDraft((current) => ({ ...current, due: value }));
  // 备注和目标数（v0.4）：展开了才提交；收起来时写的字留在草稿里，再展开还在
  const more = draft.more === true;
  const note = draft.note ?? "";
  const url = draft.url ?? "";
  const target = draft.target ?? "";
  const setMore = (
    value: Partial<Pick<Draft, "more" | "note" | "url" | "target">>,
  ) => setDraft((current) => ({ ...current, ...value }));
  const { add, submitting } = useSubmit();
  // 离线时加了还没传上的也占名额（v0.2 M42）
  const pending = pendingItems(useOutbox());
  const date = pickedDate || today;
  const used = countOnDay([...items, ...pending], date);
  const full = used >= settings.daily_limit;
  const showDate = compact && !compact.dates && date !== initialDate;
  const quota = (
    <span className="task-quota" data-full={full} role="status">
      {date === today
        ? copy.today.quota(used, settings.daily_limit)
        : formatShortDate(date, today) +
          " " +
          copy.today.dayQuota(used, settings.daily_limit)}
      {full && copy.agenda.full}
    </span>
  );

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const result = createTask(
      {
        id,
        title,
        date,
        due,
        ...(more && {
          note,
          url,
          // 空的是不设；“abc”“2.5”交给 domain 拒绝
          target: target.trim() === "" ? 0 : Number(target),
        }),
      },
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
    // 加完收起来，回到一行
    setDraft(newDraft());
    onAdded?.();
  }

  if (compact) {
    return (
      <form
        className="quick-form"
        aria-label={copy.composer.quickTitle}
        onSubmit={(event) => void handleSubmit(event)}
        onKeyDown={(event) => {
          if (
            event.key === "Escape" &&
            !event.defaultPrevented &&
            !event.nativeEvent.isComposing &&
            event.currentTarget.contains(event.target as Node) &&
            !document.querySelector("[data-slot=popover-content]")
          )
            compact.cancel();
        }}
      >
        <Input
          autoFocus
          readOnly={submitting}
          data-writing
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              (e.nativeEvent.isComposing || e.keyCode === 229)
            )
              e.preventDefault();
          }}
          aria-label={copy.today.newTitle}
          placeholder={
            initialDate ? copy.composer.newPlaceholder : copy.today.newTitle
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          title={copy.composer.details}
          aria-label={copy.composer.details}
          disabled={submitting}
          onClick={compact.details}
        >
          <Ellipsis />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          title={copy.composer.cancel}
          aria-label={copy.composer.cancel}
          disabled={submitting}
          onClick={compact.cancel}
        >
          <X />
        </Button>
        <Button
          type="submit"
          aria-label={copy.today.add}
          disabled={
            submitting || (initialDate !== undefined && (!title.trim() || full))
          }
        >
          <CornerDownLeft />
          {copy.today.add}
        </Button>
        {compact.dates && (
          <div className="quick-when">
            {[today, addDays(today, 1)].map((d, index) => (
              <button
                type="button"
                key={d}
                aria-pressed={date === d}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setPickedDate(d)}
              >
                {index ? copy.schedule.tomorrow : copy.scheduleModes.today}
              </button>
            ))}
            <DatePicker
              today={today}
              value={date}
              min={today}
              aria-label={copy.agenda.changeDate}
              onChange={setPickedDate}
              labelText={
                date <= addDays(today, 1) ? copy.agenda.otherDate : undefined
              }
            />
          </div>
        )}
        {(showDate || used >= settings.daily_limit - 1) && quota}
      </form>
    );
  }
  const extras = (
    <div className={cn("space-y-2", inline && "basis-full")}>
      <Textarea
        aria-label={copy.today.note}
        placeholder={copy.today.note}
        value={note}
        onChange={(event) => setMore({ note: event.target.value })}
      />
      <LinkField
        share
        label={copy.pools.url}
        value={url}
        onChange={(value) => setMore({ url: value })}
        onShare={({ prefill }) => {
          if (!title.trim() && prefill) setTitle(prefill);
        }}
      />
      <div className="flex items-center gap-1.5">
        <label
          className="text-muted-foreground shrink-0 text-sm"
          htmlFor={`${id}-target`}
        >
          {copy.progress.target}
        </label>
        {/* 不用 type="number"：它的校验提示跟着系统语言走，见编辑表单的进度 */}
        <Input
          id={`${id}-target`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          className="w-20"
          placeholder={copy.today.noTarget}
          value={target}
          onChange={(event) => setMore({ target: event.target.value })}
        />
      </div>
    </div>
  );

  return (
    <form
      className={cn(
        "new-task bg-card rounded-xl border",
        // 排成一行的展开后，备注和目标数折到下面一行
        inline ? "flex flex-wrap items-center gap-2 p-2" : "space-y-2 p-3",
        className,
      )}
      onSubmit={(event) => void handleSubmit(event)}
    >
      <Input
        aria-label={copy.today.newTitle}
        placeholder={
          initialDate ? copy.composer.newPlaceholder : copy.today.newTitle
        }
        className={cn(inline && "w-auto flex-1")}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      {/* 平时在标题下面；排成一行的（周视图上面）折到最下面一行 */}
      {more && !inline && extras}
      {/* 窄屏上日期、截止、“添加”一行放不下时折行；排成一行的（周视图上面）不折 */}
      <div
        className={cn(
          "flex items-center gap-2",
          inline ? "shrink-0" : "flex-wrap",
        )}
      >
        <DatePicker
          aria-label={copy.today.date}
          today={today}
          min={today}
          value={date}
          onChange={(picked) =>
            setPickedDate(!initialDate && picked === today ? "" : picked)
          }
        />
        <DueDateField value={due} onChange={setDue} min={today} />
        {/* 这两个一起折行、靠右 */}
        <div className="new-task-actions ml-auto flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size={onAdded ? "sm" : "icon"}
            className={more ? "text-primary" : "text-muted-foreground"}
            aria-label={copy.today.more}
            title={copy.today.more}
            aria-expanded={more}
            onClick={() => setMore({ more: !more })}
          >
            <NotebookPen />
            {onAdded &&
              (more ? copy.composer.hideDetails : copy.composer.moreOptions)}
          </Button>
          <Button
            type="submit"
            disabled={
              submitting ||
              (initialDate !== undefined && (!title.trim() || full))
            }
          >
            {copy.today.add}
          </Button>
        </div>
      </div>
      {more && inline && extras}
      {initialDate && (!inline || full) && quota}
    </form>
  );
}
