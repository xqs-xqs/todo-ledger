import type { ReactNode } from "react";

import { Page, StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import type { useActiveItems } from "@/data/queries";
import { addDays, type DateString } from "@/domain/dates";
import type { Settings } from "@/domain/types";
import { BoardDnd } from "@/features/drag/BoardDnd";
import { PoolBoard } from "@/features/pools/PoolBoard";
import { PoolOverview } from "@/features/pools/PoolOverview";
import { DayColumn } from "@/features/today/DayColumn";
import { ScheduleHeader } from "@/features/today/ScheduleHeader";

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
 * 组合视图（只在宽屏上有）：左边事项池看板，右边今天和明天，用来把池子里的事排进这两天。
 * 标题和日程一样，写今天的日期、已排几条和收尾入口。今天和明天之间能互相拖（挪日期）。
 */
export function ComboPage({
  nav,
  settings,
  today,
  query,
  onStartReview,
}: Props) {
  const items = query.data;

  return (
    <Page layout="board">
      <ScheduleHeader
        nav={nav}
        settings={settings}
        today={today}
        items={items}
        onStartReview={onStartReview}
      />
      <PoolOverview settings={settings} />
      <BoardDnd settings={settings} today={today} scheduleItems={items}>
        <div className="flex min-h-0 flex-1 gap-3">
          <PoolBoard
            className="min-w-0 flex-1"
            today={today}
            settings={settings}
            scheduleItems={items}
            scrollKey="combo"
          />
          {/* 底下留出和看板一样的空：看板要给横向滚动条留位置 */}
          <div className="flex shrink-0 gap-3 border-l pb-2 pl-3">
            {items ? (
              [today, addDays(today, 1)].map((date) => (
                <DayColumn
                  key={date}
                  date={date}
                  today={today}
                  settings={settings}
                  items={items}
                  scrollKey={`combo:${date}`}
                  className="w-72"
                />
              ))
            ) : (
              <div className="w-72">
                <StatusMessage
                  text={
                    query.isError ? copy.today.loadFailed : copy.common.loading
                  }
                  onRetry={
                    query.isError ? () => void query.refetch() : undefined
                  }
                />
              </div>
            )}
          </div>
        </div>
      </BoardDnd>
    </Page>
  );
}
