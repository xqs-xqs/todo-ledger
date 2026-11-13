import type { ComponentProps, ReactNode } from "react";

import { Page, PageHeader, StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import { usePoolItems } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { countInPool, poolList } from "@/domain/pools";
import type { Item, Pool, Settings } from "@/domain/types";
import { RuleSortButton } from "@/features/drag/RuleSortButton";
import { useRestoredWindowScroll } from "@/hooks/useRestoredScroll";

import { IdeaNotebook } from "./IdeaNotebook";
import { NewPoolItemForm } from "./NewPoolItemForm";
import { PoolItemCard } from "./PoolItemCard";
import { PoolTabs } from "./PoolTabs";

interface Props {
  /** 顶部的视图切换 */
  nav: ReactNode;
  settings: Settings;
  today: DateString;
  /** 日程里的任务（主页取好的），“安排到”数每天的名额 */
  scheduleItems: readonly Item[] | undefined;
  pool: Pool;
  onPoolChange: (pool: Pool) => void;
}

/**
 * 窄屏（手机）上的事项池：按池子分页，顶部写这个池子的名额，
 * 下面是添加表单和池子里的条目，新的在上。灵感是记事本的样子。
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
  // 每个池子各记各的滚动位置，关掉再打开也接着
  useRestoredWindowScroll(`pools:${pool}`, query.data !== undefined);
  const items = query.data ?? [];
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
      <PoolTabs pool={pool} onChange={onPoolChange} items={items} />
      {/* 手机上还不能拖（S2），电脑上排过的这里能排回去 */}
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
      ) : pool === "idea" ? (
        <IdeaNotebook
          today={today}
          settings={settings}
          items={items}
          scheduleItems={scheduleItems}
        />
      ) : (
        <>
          <NewPoolItemForm
            // 切换池子时写到一半的留着，所以各池共用一份
            draftKey="draft:pool-item"
            pool={pool}
            settings={settings}
            items={items}
          />
          <PoolItems
            pool={pool}
            card={{ today, settings, items, scheduleItems }}
          />
        </>
      )}
    </Page>
  );
}

function PoolItems({
  pool,
  card,
}: {
  pool: Pool;
  card: Omit<ComponentProps<typeof PoolItemCard>, "item">;
}) {
  const list = poolList(card.items, pool);
  if (list.length === 0) return <StatusMessage text={copy.pools.empty} />;
  return (
    <ul className="space-y-2">
      {list.map((item) => (
        <PoolItemCard key={item.id} item={item} {...card} />
      ))}
    </ul>
  );
}
