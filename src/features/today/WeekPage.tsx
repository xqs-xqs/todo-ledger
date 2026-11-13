import type { ReactNode } from "react";

import { Board } from "@/components/board";
import { Page, StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import type { useActiveItems } from "@/data/queries";
import { addDays, type DateString } from "@/domain/dates";
import type { Settings } from "@/domain/types";
import { BoardDnd } from "@/features/drag/BoardDnd";

import { DayColumn } from "./DayColumn";
import { NewTaskForm } from "./NewTaskForm";
import { ScheduleHeader } from "./ScheduleHeader";

/** 周视图从今天起连续几天，不显示过去的日子 */
const WEEK_DAYS = 7;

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
 * 周视图（宽屏）：从今天起 7 天，每天一列，和事项池看板是同一个看板组件。
 * 把任务拖到另一天就是挪日期：到期前直接改（调整计划），到期后要选改期标签；拖到满了的那天被拦下。
 * 更远的日子在今天列表最下面的“以后”里。
 */
export function WeekPage({
  nav,
  settings,
  today,
  query,
  onStartReview,
}: Props) {
  const items = query.data;
  const days = Array.from({ length: WEEK_DAYS }, (_, index) =>
    addDays(today, index),
  );

  return (
    <Page layout="board">
      <ScheduleHeader
        nav={nav}
        settings={settings}
        today={today}
        items={items}
        onStartReview={onStartReview}
      />
      <NewTaskForm
        inline
        className="max-w-2xl"
        today={today}
        settings={settings}
        items={items ?? []}
      />
      {items ? (
        <BoardDnd settings={settings} today={today} scheduleItems={items}>
          <Board className="flex-1" scrollKey="week">
            {days.map((date) => (
              <DayColumn
                key={date}
                date={date}
                today={today}
                settings={settings}
                items={items}
                scrollKey={`week:${date}`}
                // 宽屏上七天平分，窗口窄了就横着滚，卡片不至于太挤
                className="min-w-64 flex-1"
              />
            ))}
          </Board>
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
