import { useState, type ReactNode } from "react";

import { Page, StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import { useFirstEventDate, type useActiveItems } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import type { ListRef } from "@/domain/order";
import { dueSoonList, todayList, upcomingByDate } from "@/domain/today";
import type { Item, Settings } from "@/domain/types";
import { BoardDnd } from "@/features/drag/BoardDnd";
import { useDropColumn } from "@/features/drag/hooks";
import { RuleSortButton } from "@/features/drag/RuleSortButton";
import { useRestoredState } from "@/hooks/useRestoredState";
import { useRestoredWindowScroll } from "@/hooks/useRestoredScroll";
import { isBoolean } from "@/lib/devicePrefs";
import { formatLongDate } from "@/lib/format";

import { NewTaskForm } from "./NewTaskForm";
import { PastDayList } from "./PastDayList";
import { ScheduleHeader } from "./ScheduleHeader";
import { SortableTasks } from "./SortableTasks";
import { TaskCard } from "./TaskCard";

interface Props {
  /** 顶部的视图切换 */
  nav: ReactNode;
  /** 宽屏：切换和标题排成一行，列表还是居中的一列 */
  wide: boolean;
  settings: Settings;
  today: DateString;
  /** 日程里没处理的任务和今天完成的，由主页取好传进来（补做关卡也要用） */
  query: ReturnType<typeof useActiveItems>;
  onStartReview: () => void;
}

/**
 * 今天列表：今天要做的、快到期的（周期事项，v0.2）、今天做完的。过期没处理的先在补做里处理，不会出现在这里。
 * 快到期的是到了提醒日进了日程、还没到期的周期事项，写“还有 N 天到期”，不能在这里拖着排（它排在到期那天）。
 * 顶部一直有收尾的入口。今天要做的能拖着排顺序（手机上长按）；排过的上面有“按规则重排”。
 * 最下面是折叠起来的“以后”：计划在以后的任务都在这里看和挪。周视图、手机的本周列表都只到第 7 天，
 * 更远的只有这里看得到，所以留着它（M21 定的）。
 * 顶部的日期能往前翻到过去某天（v0.4 2.2），最早到第一条操作记录那天：那天的日程只能看，见 PastDayList。
 * 看的是哪天不记在本机：关掉再打开回到今天。
 */
export function TodayPage({
  nav,
  wide,
  settings,
  today,
  query,
  onStartReview,
}: Props) {
  const items = query.data ?? [];
  // 翻到了哪天；null 和不早于今天的都是今天（跨过日界线后，原来的“今天”自然成了过去的一天）
  const [picked, setPicked] = useState<DateString | null>(null);
  const date = picked !== null && picked < today ? picked : today;
  const first = useFirstEventDate().data ?? today;
  // 关掉再打开：滚到哪、“以后”展开没有，都和关之前一样
  useRestoredWindowScroll("today", query.data !== undefined);
  const [upcomingOpen, setUpcomingOpen] = useRestoredState(
    "upcoming-open",
    false,
    isBoolean,
  );
  const { pending, done } = todayList(items, today);
  const dueSoon = dueSoonList(items, today, settings.due_lead_days);
  const upcoming = upcomingByDate(items, today);
  const card = { today, settings, items };
  const header = (
    <ScheduleHeader
      nav={wide ? nav : undefined}
      settings={settings}
      today={today}
      items={query.data}
      onStartReview={onStartReview}
      day={{
        date,
        first: first < today ? first : today,
        onChange: (next) => setPicked(next < today ? next : null),
      }}
    />
  );

  const body =
    date < today ? (
      <PastDayList date={date} today={today} settings={settings} />
    ) : (
      <>
        <NewTaskForm {...card} />

        {query.isPending ? (
          <StatusMessage text={copy.common.loading} />
        ) : query.isError && !query.data ? (
          <StatusMessage
            text={copy.today.loadFailed}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <>
            {pending.length === 0 &&
              done.length === 0 &&
              dueSoon.length === 0 && <StatusMessage text={copy.today.empty} />}
            <RuleSortButton
              variant="text"
              list={{ kind: "day", date: today }}
              items={items}
            />
            <BoardDnd
              settings={settings}
              today={today}
              scheduleItems={query.data}
              withinList={!wide}
            >
              <SortableToday tasks={pending} {...card} />
            </BoardDnd>
            {dueSoon.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-muted-foreground px-1 text-sm">
                  {copy.today.dueSoonHeading}
                </h2>
                <ul className="space-y-2">
                  {dueSoon.map((item) => (
                    <TaskCard key={item.id} item={item} {...card} />
                  ))}
                </ul>
              </section>
            )}
            {done.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-muted-foreground px-1 text-sm">
                  {copy.today.doneHeading}
                </h2>
                <ul className="space-y-2">
                  {done.map((item) => (
                    <TaskCard key={item.id} item={item} {...card} />
                  ))}
                </ul>
              </section>
            )}
            {upcoming.length > 0 && (
              <details
                className="space-y-2"
                open={upcomingOpen}
                onToggle={(event) => setUpcomingOpen(event.currentTarget.open)}
              >
                <summary className="text-muted-foreground cursor-pointer px-1 text-sm">
                  {copy.today.upcoming(
                    upcoming.reduce(
                      (sum, group) => sum + group.items.length,
                      0,
                    ),
                  )}
                </summary>
                {upcoming.map((group) => (
                  <section key={group.date} className="space-y-2 pt-2">
                    <h3 className="text-muted-foreground flex justify-between px-1 text-xs">
                      <span>{formatLongDate(group.date)}</span>
                      <span>
                        {copy.today.dayQuota(
                          group.items.length,
                          settings.daily_limit,
                        )}
                      </span>
                    </h3>
                    <ul className="space-y-2">
                      {group.items.map((item) => (
                        <TaskCard key={item.id} item={item} {...card} />
                      ))}
                    </ul>
                  </section>
                ))}
              </details>
            )}
          </>
        )}
      </>
    );

  if (wide) {
    return (
      <Page layout="wide">
        {header}
        <div className="mx-auto max-w-md space-y-4">{body}</div>
      </Page>
    );
  }
  return (
    <Page>
      {nav}
      {header}
      {body}
    </Page>
  );
}

/**
 * 今天要做的能拖着排顺序（手机上长按）。
 * 整个列表也是接收区：指针落在两张卡片中间的空隙里，还算在这一列里排。
 */
function SortableToday({
  tasks,
  ...card
}: {
  tasks: readonly Item[];
  today: DateString;
  settings: Settings;
  items: readonly Item[];
}) {
  const list: ListRef = { kind: "day", date: card.today };
  const { ref: setDropNode } = useDropColumn(list);
  return (
    <div ref={setDropNode}>
      <SortableTasks list={list} tasks={tasks} {...card} />
    </div>
  );
}
