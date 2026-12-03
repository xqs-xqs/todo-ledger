import type { ReactNode } from "react";

import { Page, StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import type { useActiveItems } from "@/data/queries";
import { addDays, type DateString } from "@/domain/dates";
import type { Settings } from "@/domain/types";
import { BoardDnd } from "@/features/drag/BoardDnd";
import {
  clampSplit,
  COMBO_BOARD_MIN,
  COMBO_DAY_GAP,
  comboRoom,
  SPLITTER_SIZE,
} from "@/features/pools/boardSplits";
import { BoardSplitter } from "@/features/pools/BoardSplitter";
import { PoolBoard } from "@/features/pools/PoolBoard";
import { PoolOverview } from "@/features/pools/PoolOverview";
import { useBoardSplits } from "@/features/pools/useBoardSplits";
import { DayColumn } from "@/features/today/DayColumn";
import { ScheduleHeader } from "@/features/today/ScheduleHeader";
import { useElementWidth } from "@/hooks/useElementWidth";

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
 * 两边之间的分界线能拖（v0.3 M51），右边两列一起变宽窄，每台设备各记各的。
 */
export function ComboPage({
  nav,
  settings,
  today,
  query,
  onStartReview,
}: Props) {
  const items = query.data;
  // 右边每列多宽：本机记的，再看窗口放不放得下（左边的看板至少留 COMBO_BOARD_MIN）
  const [containerRef, containerWidth] = useElementWidth();
  const room =
    containerWidth === undefined ? undefined : comboRoom(containerWidth);
  const dayWidth = clampSplit("combo", useBoardSplits().combo, room);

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
        <div ref={containerRef} className="flex min-h-0 flex-1">
          <PoolBoard
            className="flex-1"
            style={{ minWidth: COMBO_BOARD_MIN }}
            today={today}
            settings={settings}
            scheduleItems={items}
            scrollKey="combo"
            dragRecurring
          />
          {/* 左右两边的分界线（v0.3）：拖动调右边两列的宽窄，左边的看板至少留一列灵感那么宽 */}
          <BoardSplitter
            id="combo"
            value={dayWidth}
            room={room}
            line
            className="mb-2"
            style={{ width: SPLITTER_SIZE.combo }}
          />
          {/* 底下留出和看板一样的空：看板要给横向滚动条留位置 */}
          <div className="flex shrink-0 pb-2" style={{ gap: COMBO_DAY_GAP }}>
            {items ? (
              [today, addDays(today, 1)].map((date) => (
                <DayColumn
                  key={date}
                  date={date}
                  today={today}
                  settings={settings}
                  items={items}
                  scrollKey={`combo:${date}`}
                  style={{ width: dayWidth }}
                />
              ))
            ) : (
              <div style={{ width: dayWidth * 2 + COMBO_DAY_GAP }}>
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
