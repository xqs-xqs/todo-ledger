import type { ReactNode } from "react";

import { Page, PageHeader } from "@/components/page";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import type { Item, Settings } from "@/domain/types";
import { BoardDnd } from "@/features/drag/BoardDnd";

import { useRestoredState } from "@/hooks/useRestoredState";

import { PoolBoard } from "./PoolBoard";
import { PoolOverview } from "./PoolOverview";
import { PoolPage } from "./PoolPage";
import { isPoolTabOrNull, type PoolTab } from "./poolTab";

interface Props {
  /** 顶部的视图切换 */
  nav: ReactNode;
  settings: Settings;
  today: DateString;
  /** 日程里的任务（主页取好的），“安排到”数每天的名额 */
  scheduleItems: readonly Item[] | undefined;
}

/**
 * 宽屏上的事项池视图：整页是看板，卡片能拖到别的池子（换池）。手机上是按池子分页（PoolsPage）。
 * 点列头的池子名进这个池子自己的一页（v0.5 1.6，PoolPage），停在哪一页记在本机，关掉再打开还在。
 * 回到看板时看板重新挂上，各列滚到哪本来就记在本机（useRestoredScroll），所以滚动位置还在。
 */
export function PoolBoardPage({ nav, settings, today, scheduleItems }: Props) {
  const [page, setPage] = useRestoredState<PoolTab | null>(
    "pool-page",
    null,
    isPoolTabOrNull,
  );
  if (page !== null) {
    return (
      <PoolPage
        nav={nav}
        settings={settings}
        today={today}
        scheduleItems={scheduleItems}
        tab={page}
        onBack={() => setPage(null)}
      />
    );
  }
  return (
    <Page layout="board">
      <PageHeader nav={nav} title={copy.pools.title} />
      <PoolOverview settings={settings} />
      <BoardDnd settings={settings} today={today} scheduleItems={scheduleItems}>
        <PoolBoard
          className="flex-1"
          today={today}
          settings={settings}
          scheduleItems={scheduleItems}
          scrollKey="pools"
          onOpenPool={setPage}
        />
      </BoardDnd>
    </Page>
  );
}
