import { Plus, X } from "lucide-react";
import { useState } from "react";

import { Board, BoardColumn, ColumnEmpty } from "@/components/board";
import { StatusMessage } from "@/components/page";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { usePoolItems } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { countInPool, poolList } from "@/domain/pools";
import { POOLS, type Item, type Pool, type Settings } from "@/domain/types";

import { IdeaNotebook } from "./IdeaNotebook";
import { NewPoolItemForm } from "./NewPoolItemForm";
import { PoolItemCard } from "./PoolItemCard";

interface Props {
  today: DateString;
  settings: Settings;
  /** 日程里的任务，“安排到”数每天的名额 */
  scheduleItems: readonly Item[] | undefined;
  className?: string;
}

/**
 * 宽屏上的事项池：看板，每个池子一列，列头写名额（满了标红）。
 * 事项池视图和组合视图的左边都用它；手机上是按池子分页（PoolsPage）。
 */
export function PoolBoard({
  today,
  settings,
  scheduleItems,
  className,
}: Props) {
  const query = usePoolItems();
  if (!query.data) {
    return query.isError ? (
      <StatusMessage
        text={copy.pools.loadFailed}
        onRetry={() => void query.refetch()}
      />
    ) : (
      <StatusMessage text={copy.common.loading} />
    );
  }
  const items = query.data;
  return (
    <Board className={className}>
      {POOLS.map((pool) => (
        <PoolColumn
          key={pool}
          pool={pool}
          today={today}
          settings={settings}
          items={items}
          scheduleItems={scheduleItems}
        />
      ))}
    </Board>
  );
}

/**
 * 看板里的一个池子。添加表单平时收着，点列头的“+”展开，加完不收，方便接着加。
 * 灵感是记事本，输入框一直在最上面。
 */
function PoolColumn({
  pool,
  today,
  settings,
  items,
  scheduleItems,
}: Omit<Props, "className"> & { pool: Pool; items: readonly Item[] }) {
  const [adding, setAdding] = useState(false);
  const count = countInPool(items, pool);
  const limit = settings.pool_limits[pool];
  const name = copy.pools.names[pool];
  const card = { today, settings, items, scheduleItems };
  const list = poolList(items, pool);
  const toggleLabel = adding ? copy.board.closeAdd : copy.board.add(name);

  return (
    <BoardColumn
      title={name}
      count={copy.board.count(count, limit)}
      full={count >= limit}
      // 卡片右边有两个按钮，太窄的话标题一行只剩几个字
      className="w-80"
      actions={
        pool !== "idea" && (
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground size-8"
            aria-label={toggleLabel}
            aria-expanded={adding}
            title={toggleLabel}
            onClick={() => setAdding((open) => !open)}
          >
            {adding ? <X /> : <Plus />}
          </Button>
        )
      }
    >
      {pool === "idea" ? (
        <IdeaNotebook {...card} />
      ) : (
        <>
          {adding && (
            <NewPoolItemForm pool={pool} settings={settings} items={items} />
          )}
          {list.length === 0 ? (
            <ColumnEmpty text={copy.pools.empty} />
          ) : (
            <ul className="space-y-2">
              {list.map((item) => (
                <PoolItemCard key={item.id} item={item} {...card} />
              ))}
            </ul>
          )}
        </>
      )}
    </BoardColumn>
  );
}
