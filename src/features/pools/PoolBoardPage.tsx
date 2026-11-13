import type { ReactNode } from "react";

import { Page, PageHeader } from "@/components/page";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import type { Item, Settings } from "@/domain/types";
import { BoardDnd } from "@/features/drag/BoardDnd";

import { PoolBoard } from "./PoolBoard";
import { PoolOverview } from "./PoolOverview";

interface Props {
  /** 顶部的视图切换 */
  nav: ReactNode;
  settings: Settings;
  today: DateString;
  /** 日程里的任务（主页取好的），“安排到”数每天的名额 */
  scheduleItems: readonly Item[] | undefined;
}

/** 宽屏上的事项池视图：整页是看板，卡片能拖到别的池子（换池）。手机上是按池子分页（PoolsPage）。 */
export function PoolBoardPage({ nav, settings, today, scheduleItems }: Props) {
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
        />
      </BoardDnd>
    </Page>
  );
}
