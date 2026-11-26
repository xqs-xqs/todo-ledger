import { Plus, X } from "lucide-react";
import { Board, BoardColumn, ColumnEmpty } from "@/components/board";
import { StatusMessage } from "@/components/page";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { usePoolItems } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { countInPool, poolList } from "@/domain/pools";
import type { Item, Pool, Settings } from "@/domain/types";
import {
  useArranged,
  useDraggableCard,
  useDropColumn,
} from "@/features/drag/hooks";
import type { ListRef } from "@/features/drag/lists";
import { RuleSortButton } from "@/features/drag/RuleSortButton";
import { SortableList } from "@/features/drag/SortableList";
import { RecurringColumn } from "@/features/recurring/RecurringPanel";
import { useRestoredState } from "@/hooks/useRestoredState";
import { isBoolean } from "@/lib/devicePrefs";

import { gridShape, isHidden, visibleGrid } from "./boardColumns";
import { IdeaNotebook } from "./IdeaNotebook";
import { NewPoolItemForm } from "./NewPoolItemForm";
import { poolColumnId } from "./poolColumnId";
import { PoolItemCard } from "./PoolItemCard";
import { useBoardColumns } from "./useBoardColumns";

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
 * 宽屏上的事项池看板，列头写名额（满了标红）。
 * 灵感在最左边占满一整列，想到什么打开就能写；其余九个和周期事项（倒计时，v0.2）在右边的格子里，
 * 默认排成两行各五个，每格半屏高。哪些列显示、格子里的顺序每台设备自己调（M43，boardColumns.ts），
 * 显示的不超过五列时排一行，每格占满高度。
 * 每格最窄 208px（卡片上的按钮悬停才出现，窄一点也放得下标题），窗口放不下时整块横着滚（组合视图左边就是这样）。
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
  const layout = useBoardColumns();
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
  const column = (pool: Pool, className: string) => (
    <PoolColumn
      key={pool}
      pool={pool}
      today={today}
      settings={settings}
      items={query.data}
      scheduleItems={scheduleItems}
      scrollKey={`${scrollKey}:${pool}`}
      className={className}
    />
  );
  const grid = visibleGrid(layout);
  const shape = gridShape(grid.length);
  const showIdea = !isHidden(layout, "idea");
  return (
    <Board className={className} scrollKey={scrollKey}>
      {/* 右边的格子都隐藏了时，灵感不用挤在一条窄列里 */}
      {showIdea && column("idea", grid.length > 0 ? "w-72" : "w-full max-w-xl")}
      {grid.length > 0 && (
        <div
          className="grid flex-1 gap-3"
          style={{
            gridTemplateColumns: `repeat(${shape.columns}, minmax(13rem, 1fr))`,
            gridTemplateRows: `repeat(${shape.rows}, minmax(0, 1fr))`,
          }}
        >
          {grid.map((id) =>
            id === "recurring" ? (
              <RecurringColumn
                key={id}
                today={today}
                settings={settings}
                scheduleItems={scheduleItems}
                scrollKey={`${scrollKey}:recurring`}
                className="min-h-0"
              />
            ) : (
              column(id, "min-h-0")
            ),
          )}
        </div>
      )}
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
  className,
}: Props & { pool: Pool; items: readonly Item[] }) {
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
      className={className}
      id={poolColumnId(pool)}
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
              today={today}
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
  // 看板的格子窄，两个按钮平时收起来，鼠标移上去或键盘聚焦时才出现
  return <PoolItemCard {...card} drag={drag} compact />;
}
