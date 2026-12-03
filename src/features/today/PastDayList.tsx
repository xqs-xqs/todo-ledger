// 查看过去某天（v0.4 2.2）：那天的日程，只能看。规则在 src/domain/pastDay.ts，这里只负责画。
import { Check } from "lucide-react";

import { Fold, FoldToggle } from "@/components/fold";
import { ItemTitle } from "@/components/item-title";
import { NoteText } from "@/components/note-text";
import { StatusMessage } from "@/components/page";
import { ProgressBar } from "@/components/progress-bar";
import { copy } from "@/copy";
import { usePastDayData, useTags } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import {
  pastDay,
  type PastOutcome,
  type PastReason,
  type PastTask,
} from "@/domain/pastDay";
import type { Settings } from "@/domain/types";
import { useFold } from "@/hooks/useFold";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import { TaskMeta } from "./TaskMeta";

interface Props {
  date: DateString;
  today: DateString;
  settings: Settings;
}

/**
 * 那天没做完的在上面，下面是“已完成”，和今天列表一样。换一天时先接着显示前一天的（淡一点），不闪“加载中”。
 * 没有新建、收尾入口、勾选框和“更多操作”。
 */
export function PastDayList({ date, today, settings }: Props) {
  const query = usePastDayData(date);
  const tags = useTags().tags.data;
  if (query.isPending) return <StatusMessage text={copy.common.loading} />;
  if (query.isError && !query.data) {
    return (
      <StatusMessage
        text={copy.pastDay.loadFailed}
        onRetry={() => void query.refetch()}
      />
    );
  }
  // 先显示的可能是前一天的，按它自己的日期算
  const { date: shown, ...data } = query.data;
  const { pending, done } = pastDay({
    date: shown,
    dayBoundary: settings.day_boundary,
    ...data,
  });
  // 标签名还没取到时先不写标签，取到了再补上
  const tagNames = new Map(tags?.map((tag) => [tag.id, tag.name]));
  const card = { date: shown, today, settings, tagNames };
  return (
    <div
      className={cn(
        "space-y-4 transition-opacity",
        query.isPlaceholderData && "opacity-60",
      )}
    >
      {pending.length === 0 && done.length === 0 && (
        <StatusMessage text={copy.pastDay.empty} />
      )}
      {pending.length > 0 && (
        <ul className="space-y-2">
          {pending.map((task) => (
            <PastTaskCard key={task.item.id} task={task} {...card} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-muted-foreground px-1 text-sm">
            {copy.today.doneHeading}
          </h2>
          <ul className="space-y-2">
            {done.map((task) => (
              <PastTaskCard key={task.item.id} task={task} {...card} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * 那天的一条任务：和今天列表的卡片长得一样，只是左边的勾不能点、没有“更多操作”，备注里的清单也不能勾。
 * “原定 · 已拖 · 改期”和截止日期按那天算（拖延算到那天，做完的定格在完成那天）。
 * 没做完的最下面一行写后来怎么样了，后面跟着那次选的标签和说明的开头（v0.5 2.4）。
 */
function PastTaskCard({
  task,
  date,
  today,
  settings,
  tagNames,
}: {
  task: PastTask;
  date: DateString;
  today: DateString;
  settings: Settings;
  tagNames: ReadonlyMap<string, string>;
}) {
  const { item, outcome, reason } = task;
  const done = outcome.kind === "done";
  const fold = useFold(item.id);
  return (
    <li className="bg-card text-card-foreground flex items-start gap-3 rounded-xl border p-3">
      <span
        role="img"
        aria-label={done ? copy.pastDay.done : copy.pastDay.notDone}
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2",
          done
            ? "border-primary bg-primary text-primary-foreground"
            : "border-muted-foreground/25",
        )}
      >
        {done && <Check className="size-3.5" strokeWidth={3} />}
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <Fold fold={fold} part="title">
          <ItemTitle
            item={item}
            className={cn(
              done &&
                (item.url
                  ? "line-through opacity-60"
                  : "text-muted-foreground line-through"),
            )}
          />
        </Fold>
        {item.note && (
          <Fold
            fold={fold}
            part="note"
            className="text-muted-foreground text-sm"
          >
            <NoteText text={item.note} />
          </Fold>
        )}
        <FoldToggle fold={fold} />
        <ProgressBar item={item} />
        <TaskMeta item={item} today={date} settings={settings} />
        {!done && (
          <p className="text-muted-foreground line-clamp-2 text-sm break-words">
            {[
              outcomeText(outcome, today),
              ...reasonParts(reason, tagNames),
            ].join(copy.task.separator)}
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * 后来怎么样了后面跟的原因：标签名用“、”连起来，再是说明（换行换成空格）。
 * 整行最多两行，长的说明只看得到开头。
 */
function reasonParts(
  reason: PastReason | undefined,
  tagNames: ReadonlyMap<string, string>,
): string[] {
  if (!reason) return [];
  const names = reason.tags.flatMap((tag) => {
    const name = tagNames.get(tag);
    return name === undefined ? [] : [name];
  });
  const note = reason.note.replace(/\s+/g, " ");
  return [
    ...(names.length > 0 ? [names.join("、")] : []),
    ...(note !== "" ? [note] : []),
  ];
}

function outcomeText(outcome: PastOutcome, today: DateString): string {
  const { outcome: text } = copy.pastDay;
  switch (outcome.kind) {
    case "defer":
    case "reschedule":
    case "adjust":
      return text[outcome.kind](formatShortDate(outcome.date, today));
    case "done":
      return "";
    default:
      return text[outcome.kind];
  }
}
