import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

import { Page, PageHeader, StatusMessage } from "@/components/page";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { usePoolItems, useRecurring } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { countInPool } from "@/domain/pools";
import type { Item, Settings } from "@/domain/types";
import { BoardDnd } from "@/features/drag/BoardDnd";
import { RuleSortButton } from "@/features/drag/RuleSortButton";
import { RecurringPage } from "@/features/recurring/RecurringPanel";
import { useRestoredWindowScroll } from "@/hooks/useRestoredScroll";

import { IdeaNotebook } from "./IdeaNotebook";
import { NewPoolItemForm } from "./NewPoolItemForm";
import { RECURRING_TAB, type PoolTab } from "./poolTab";
import { PoolItems } from "./PoolsPage";

interface Props {
  /** 顶部的视图切换 */
  nav: ReactNode;
  /** 新主题已有外层导航和连接状态。 */
  embedded?: boolean;
  settings: Settings;
  today: DateString;
  /** 日程里的任务（主页取好的），“安排到”数每天的名额 */
  scheduleItems: readonly Item[] | undefined;
  /** 哪个池子；周期事项也能这样打开 */
  tab: PoolTab;
  /** 左上角回到看板 */
  onBack: () => void;
}

/**
 * 宽屏上单个池子一页（v0.5 1.6）：看板里一个池子只看得到两三条，点列头的池子名进到这里。
 * 和手机上一个池子一页一样：最上面是添加框（一直在，不用点“+”），下面一列卡片，比看板的格子宽，
 * 整页上下滚。能拖着排顺序（和看板里是同一个顺序）、安排到、编辑；拖不到别处，换池用编辑。
 * 灵感是记事本，周期事项是新建表单加倒计时。停在这一页记在本机，关掉再打开还在（PoolBoardPage）。
 */
export function PoolPage({
  nav,
  embedded,
  settings,
  today,
  scheduleItems,
  tab,
  onBack,
}: Props) {
  const query = usePoolItems();
  const recurring = useRecurring().data;
  // 每个池子各记各的滚动位置，和手机上的分开记
  useRestoredWindowScroll(
    `pool-page:${tab}`,
    tab === RECURRING_TAB ? recurring !== undefined : query.data !== undefined,
  );
  const items = query.data ?? [];
  const isRecurring = tab === RECURRING_TAB;
  const name = isRecurring ? copy.recurring.name : copy.pools.names[tab];
  const active = recurring?.filter((entry) => !entry.stopped).length;
  const subtitle = isRecurring
    ? active === undefined
      ? undefined
      : copy.board.page.recurring(active)
    : query.data &&
      copy.board.page.quota(countInPool(items, tab), settings.pool_limits[tab]);

  const body = () => {
    if (isRecurring) {
      return (
        <RecurringPage
          today={today}
          settings={settings}
          scheduleItems={scheduleItems}
        />
      );
    }
    if (query.isPending) return <StatusMessage text={copy.common.loading} />;
    if (query.isError && !query.data) {
      return (
        <StatusMessage
          text={copy.pools.loadFailed}
          onRetry={() => void query.refetch()}
        />
      );
    }
    return (
      <>
        <RuleSortButton
          variant="text"
          list={{ kind: "pool", pool: tab }}
          items={items}
        />
        {/* 只有这一列，拖到别处没有意义：和手机上一样只能在列表里排 */}
        <BoardDnd
          settings={settings}
          today={today}
          scheduleItems={scheduleItems}
          withinList
        >
          {tab === "idea" ? (
            <IdeaNotebook
              today={today}
              settings={settings}
              items={items}
              scheduleItems={scheduleItems}
              draggable
            />
          ) : (
            <>
              <NewPoolItemForm
                // 和看板里这一列的添加框共用一份：写了一半回到看板，展开还在
                draftKey={`draft:pool-item:${tab}`}
                pool={tab}
                settings={settings}
                items={items}
                today={today}
              />
              <PoolItems
                pool={tab}
                card={{ today, settings, items, scheduleItems }}
              />
            </>
          )}
        </BoardDnd>
      </>
    );
  };

  return (
    <Page layout={embedded ? "narrow" : "wide"}>
      <PageHeader
        embedded={embedded}
        nav={nav}
        title={
          <span className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="-ml-2"
              aria-label={copy.board.page.back}
              title={copy.board.page.back}
              onClick={onBack}
            >
              <ArrowLeft />
            </Button>
            <span className="truncate">{name}</span>
          </span>
        }
        subtitle={subtitle}
      />
      <div className="mx-auto max-w-2xl space-y-4">{body()}</div>
    </Page>
  );
}
