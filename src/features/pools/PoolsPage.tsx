import type { ComponentProps, ReactNode } from "react";

import { Page, PageHeader, StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import { usePoolItems, useRecurring } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { countInPool, poolList } from "@/domain/pools";
import type { Item, Pool, Settings } from "@/domain/types";
import { BoardDnd } from "@/features/drag/BoardDnd";
import {
  useArranged,
  useDraggableCard,
  useDropColumn,
} from "@/features/drag/hooks";
import type { ListRef } from "@/features/drag/lists";
import { RuleSortButton } from "@/features/drag/RuleSortButton";
import { SortableList } from "@/features/drag/SortableList";
import { RecurringPage } from "@/features/recurring/RecurringPanel";
import { useRestoredWindowScroll } from "@/hooks/useRestoredScroll";

import { IdeaNotebook } from "./IdeaNotebook";
import { NewPoolItemForm } from "./NewPoolItemForm";
import { PoolItemCard } from "./PoolItemCard";
import { RECURRING_TAB, type PoolTab } from "./poolTab";
import { PoolTabs } from "./PoolTabs";

interface Props {
  /** 顶部的视图切换 */
  nav: ReactNode;
  settings: Settings;
  today: DateString;
  /** 日程里的任务（主页取好的），“安排到”数每天的名额 */
  scheduleItems: readonly Item[] | undefined;
  pool: PoolTab;
  onPoolChange: (pool: PoolTab) => void;
}

/**
 * 窄屏（手机）上的事项池：按池子分页，顶部写这个池子的名额，
 * 下面是添加表单和池子里的条目，新的在上。灵感是记事本的样子。
 * 条目能长按拖着排顺序，只能在这个池子里排；排进日程用“安排到”，换池用“编辑”。
 * 最后一个标签是周期事项：新建表单和倒计时。
 */
export function PoolsPage({
  nav,
  settings,
  today,
  scheduleItems,
  pool,
  onPoolChange,
}: Props) {
  const query = usePoolItems();
  const recurring = useRecurring().data;
  const recurringCount = recurring?.filter((entry) => !entry.stopped).length;
  // 每个池子各记各的滚动位置，关掉再打开也接着
  useRestoredWindowScroll(
    `pools:${pool}`,
    pool === RECURRING_TAB ? recurring !== undefined : query.data !== undefined,
  );
  const items = query.data ?? [];
  const tabs = (
    <PoolTabs
      pool={pool}
      onChange={onPoolChange}
      items={items}
      recurring={{ count: recurringCount }}
    />
  );

  if (pool === RECURRING_TAB) {
    return (
      <Page>
        {nav}
        <PageHeader
          title={copy.pools.title}
          subtitle={
            recurringCount === undefined
              ? undefined
              : `${copy.recurring.name} ${copy.recurring.count(recurringCount)}`
          }
        />
        {tabs}
        <RecurringPage
          today={today}
          settings={settings}
          scheduleItems={scheduleItems}
        />
      </Page>
    );
  }

  const name = copy.pools.names[pool];
  return (
    <Page>
      {nav}
      <PageHeader
        title={copy.pools.title}
        subtitle={
          query.data &&
          copy.pools.quota(
            name,
            countInPool(items, pool),
            settings.pool_limits[pool],
          )
        }
      />
      {tabs}
      <RuleSortButton
        variant="text"
        list={{ kind: "pool", pool }}
        items={items}
      />

      {query.isPending ? (
        <StatusMessage text={copy.common.loading} />
      ) : query.isError && !query.data ? (
        <StatusMessage
          text={copy.pools.loadFailed}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <BoardDnd
          settings={settings}
          today={today}
          scheduleItems={scheduleItems}
          withinList
        >
          {pool === "idea" ? (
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
                // 切换池子时写到一半的留着，所以各池共用一份
                draftKey="draft:pool-item"
                pool={pool}
                settings={settings}
                items={items}
                today={today}
              />
              <PoolItems
                pool={pool}
                card={{ today, settings, items, scheduleItems }}
              />
            </>
          )}
        </BoardDnd>
      )}
    </Page>
  );
}

/**
 * 池子里的条目，能长按拖着排顺序（只能在 BoardDnd 里面用）；刚排完、还在提交时按拖到的顺序显示。
 * 宽屏上单个池子一页（v0.5 1.6）也用它。
 */
export function PoolItems({
  pool,
  card,
}: {
  pool: Pool;
  card: Omit<ComponentProps<typeof PoolItemCard>, "item" | "drag">;
}) {
  const list: ListRef = { kind: "pool", pool };
  // 整个列表都算这个池子：指针落在两张卡片中间的空隙里，还算在这里排
  const { ref } = useDropColumn(list);
  const listed = useArranged(list, poolList(card.items, pool));
  if (listed.length === 0) return <StatusMessage text={copy.pools.empty} />;
  return (
    <SortableList list={list} items={listed}>
      <ul ref={ref} className="space-y-2">
        {listed.map((item) => (
          <DraggablePoolItem key={item.id} item={item} from={list} {...card} />
        ))}
      </ul>
    </SortableList>
  );
}

function DraggablePoolItem({
  from,
  ...card
}: Omit<ComponentProps<typeof PoolItemCard>, "drag"> & { from: ListRef }) {
  const drag = useDraggableCard(card.item, from);
  return <PoolItemCard {...card} drag={drag} />;
}
