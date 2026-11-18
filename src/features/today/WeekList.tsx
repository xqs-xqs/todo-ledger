import type { ReactNode } from "react";

import { Page, StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import type { useActiveItems } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import type { ListRef } from "@/domain/order";
import { countOnDay } from "@/domain/schedule";
import { dayList, todayList } from "@/domain/today";
import type { Item, Settings } from "@/domain/types";
import { BoardDnd } from "@/features/drag/BoardDnd";
import { useDropColumn } from "@/features/drag/hooks";
import { RuleSortButton } from "@/features/drag/RuleSortButton";
import { useRestoredWindowScroll } from "@/hooks/useRestoredScroll";
import { formatLongDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import { NewTaskForm } from "./NewTaskForm";
import { ScheduleHeader } from "./ScheduleHeader";
import { SortableTasks } from "./SortableTasks";
import { TaskCard } from "./TaskCard";
import { dayBadge, weekDays } from "./week";

interface Props {
  /** 顶部的视图切换 */
  nav: ReactNode;
  settings: Settings;
  today: DateString;
  /** 日程里没处理的任务和今天完成的（主页取好的） */
  query: ReturnType<typeof useActiveItems>;
  onStartReview: () => void;
}

/**
 * 手机上的本周列表：和宽屏的周视图一样从今天起 7 天，每天一段竖着排下来。
 * 每天的任务能长按拖着排顺序，只能在那一天里排；挪到别的日子用卡片上的“更多操作”。
 * 更远的日子在今天列表最下面的“以后”里。
 */
export function WeekList({
  nav,
  settings,
  today,
  query,
  onStartReview,
}: Props) {
  const items = query.data;
  // 关掉再打开：滚到哪和关之前一样
  useRestoredWindowScroll("week", items !== undefined);
  const days = weekDays(today);

  return (
    <Page>
      {nav}
      <ScheduleHeader
        settings={settings}
        today={today}
        items={items}
        onStartReview={onStartReview}
      />
      <NewTaskForm today={today} settings={settings} items={items ?? []} />
      {items ? (
        <BoardDnd
          settings={settings}
          today={today}
          scheduleItems={items}
          withinList
        >
          {days.map((date) => (
            <DaySection
              key={date}
              date={date}
              today={today}
              settings={settings}
              items={items}
            />
          ))}
        </BoardDnd>
      ) : (
        <StatusMessage
          text={query.isError ? copy.today.loadFailed : copy.common.loading}
          onRetry={query.isError ? () => void query.refetch() : undefined}
        />
      )}
    </Page>
  );
}

/**
 * 一天：标题写日期、今天 / 明天、已排几条（满了标红），手动排过的有“按规则重排”。
 * 今天那一段和今天列表一样，下面还有今天做完的。
 */
function DaySection({
  date,
  today,
  settings,
  items,
}: {
  date: DateString;
  today: DateString;
  settings: Settings;
  items: readonly Item[];
}) {
  const list: ListRef = { kind: "day", date };
  // 整段都算这一天：指针落在两张卡片中间的空隙里，还算在这一天里排
  const { ref } = useDropColumn(list);
  const { pending, done } =
    date === today
      ? todayList(items, today)
      : { pending: dayList(items, date), done: [] };
  const count = countOnDay(items, date);
  const limit = settings.daily_limit;
  const badge = dayBadge(date, today);
  const card = { today, settings, items };

  return (
    <section ref={ref} className="space-y-2">
      <h2 className="flex min-h-8 items-center gap-2 px-1 text-sm">
        <span className="font-medium">{formatLongDate(date)}</span>
        {badge && <span className="text-primary text-xs">{badge}</span>}
        <span
          className={cn(
            "text-muted-foreground ml-auto text-xs",
            count >= limit && "text-destructive",
          )}
        >
          {copy.today.dayQuota(count, limit)}
        </span>
        <RuleSortButton list={list} items={items} />
      </h2>
      {pending.length === 0 && done.length === 0 ? (
        <p className="text-muted-foreground px-1 pb-2 text-sm">
          {copy.board.noTasks}
        </p>
      ) : (
        <SortableTasks list={list} tasks={pending} {...card} />
      )}
      {done.length > 0 && (
        <>
          <h3 className="text-muted-foreground px-1 pt-1 text-xs">
            {copy.today.doneHeading}
          </h3>
          <ul className="space-y-2">
            {done.map((item) => (
              <TaskCard key={item.id} item={item} {...card} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
