import { Plus, X } from "lucide-react";
import { Board, BoardColumn, ColumnEmpty } from "@/components/board";
import { StatusMessage } from "@/components/page";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { usePoolItems } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { countInPool, poolList } from "@/domain/pools";
import { POOLS, type Item, type Pool, type Settings } from "@/domain/types";
import {
  useArranged,
  useDraggableCard,
  useDropColumn,
} from "@/features/drag/hooks";
import type { ListRef } from "@/features/drag/lists";
import { RuleSortButton } from "@/features/drag/RuleSortButton";
import { SortableList } from "@/features/drag/SortableList";
import { useRestoredState } from "@/hooks/useRestoredState";
import { isBoolean } from "@/lib/devicePrefs";

import { IdeaNotebook } from "./IdeaNotebook";
import { NewPoolItemForm } from "./NewPoolItemForm";
import { PoolItemCard } from "./PoolItemCard";

interface Props {
  today: DateString;
  settings: Settings;
  /** 日程里的任务，“安排到”数每天的名额 */
  scheduleItems: readonly Item[] | undefined;
  /** 看板滚到哪记在这个键下（事项池视图和组合视图各记各的），每列再加上池子 */
  scrollKey: string;
  className?: string;
}

/**
 * 宽屏上的事项池：看板，每个池子一列，列头写名额（满了标红）。
 * 事项池视图和组合视图的左边都用它（只能在 BoardDnd 里面用）；手机上是按池子分页（PoolsPage）。
 * 卡片能拖到别的池子（换池），组合视图里还能拖进今天、明天。
 */
export function PoolBoard({
  today,
  settings,
  scheduleItems,
  scrollKey,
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
    <Board className={className} scrollKey={scrollKey}>
      {POOLS.map((pool) => (
        <PoolColumn
          key={pool}
          pool={pool}
          today={today}
          settings={settings}
          items={items}
          scheduleItems={scheduleItems}
          scrollKey={`${scrollKey}:${pool}`}
        />
      ))}
    </Board>
  );
}

/**
 * 看板里的一个池子。添加表单平时收着，点列头的“+”展开，加完不收，方便接着加。
 * 灵感是记事本，输入框一直在最上面。卡片能在列里拖着排顺序，手动排过的列头有“按规则重排”。
 */
function PoolColumn({
  pool,
  today,
  settings,
  items,
  scheduleItems,
  scrollKey,
}: Omit<Props, "className"> & { pool: Pool; items: readonly Item[] }) {
  // 展开着的添加表单关掉再打开还展开着
  const [adding, setAdding] = useRestoredState(
    `adding:${pool}`,
    false,
    isBoolean,
  );
  const list: ListRef = { kind: "pool", pool };
  const drop = useDropColumn(list);
  const count = countInPool(items, pool);
  const limit = settings.pool_limits[pool];
  const name = copy.pools.names[pool];
  const card = { today, settings, items, scheduleItems };
  const listed = useArranged(list, poolList(items, pool));
  const toggleLabel = adding ? copy.board.closeAdd : copy.board.add(name);

  return (
    <BoardColumn
      title={name}
      count={copy.board.count(count, limit)}
      full={count >= limit}
      // 卡片右边有两个按钮，太窄的话标题一行只剩几个字
      className="w-80"
      dropRef={drop.ref}
      highlight={drop.verdict && "accept"}
      scrollKey={scrollKey}
      actions={
        <>
          <RuleSortButton list={list} items={items} />
          {pool !== "idea" && (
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
          )}
        </>
      }
    >
      {pool === "idea" ? (
        <IdeaNotebook {...card} draggable />
      ) : (
        <>
          {adding && (
            <NewPoolItemForm
              draftKey={`draft:pool-item:${pool}`}
              pool={pool}
              settings={settings}
              items={items}
            />
          )}
          {listed.length === 0 ? (
            <ColumnEmpty text={copy.pools.empty} />
          ) : (
            <SortableList list={list} items={listed}>
              <ul className="space-y-2">
                {listed.map((item) => (
                  <DraggablePoolItem
                    key={item.id}
                    item={item}
                    from={list}
                    {...card}
                  />
                ))}
              </ul>
            </SortableList>
          )}
        </>
      )}
    </BoardColumn>
  );
}

function DraggablePoolItem({
  from,
  ...card
}: Omit<Parameters<typeof PoolItemCard>[0], "drag"> & { from: ListRef }) {
  const drag = useDraggableCard(card.item, from);
  return <PoolItemCard {...card} drag={drag} />;
}
