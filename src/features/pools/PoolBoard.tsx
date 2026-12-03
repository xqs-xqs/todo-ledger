import { Plus, X } from "lucide-react";
import { useRef, type CSSProperties } from "react";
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
import { SPLITTER_SIZE } from "./boardSplits";
import { BoardSplitter } from "./BoardSplitter";
import { IdeaNotebook } from "./IdeaNotebook";
import { NewPoolItemForm } from "./NewPoolItemForm";
import { poolColumnId } from "./poolColumnId";
import { PoolItemCard } from "./PoolItemCard";
import { RECURRING_TAB, type PoolTab } from "./poolTab";
import { useBoardColumns } from "./useBoardColumns";
import { useBoardSplits } from "./useBoardSplits";

interface Props {
  today: DateString;
  settings: Settings;
  /** 日程里的任务，“安排到”数每天的名额 */
  scheduleItems: readonly Item[] | undefined;
  /** 看板滚到哪记在这个键下（事项池视图和组合视图各记各的），每列再加上池子 */
  scrollKey: string;
  className?: string;
  style?: CSSProperties;
  /** 给了的话列头的池子名能点，进这个池子自己的一页（v0.5 1.6）；组合视图不给 */
  onOpenPool?: (tab: PoolTab) => void;
  /** 周期事项能拖进今天、明天提前安排（v0.5 1.7）：组合视图才有日子可放 */
  dragRecurring?: boolean;
}

/**
 * 宽屏上的事项池看板，列头写名额（满了标红）。
 * 灵感在最左边占满一整列，想到什么打开就能写；其余九个和周期事项（倒计时，v0.2）在右边的格子里，
 * 默认排成两行各五个，每格半屏高。哪些列显示、格子里的顺序每台设备自己调（M43，boardColumns.ts），
 * 显示的不超过五列时排一行，每格占满高度。
 * 每格最窄 208px（卡片上的按钮悬停才出现，窄一点也放得下标题），窗口放不下时整块横着滚（组合视图左边就是这样）。
 * 灵感和格子之间、格子上下两排之间的分界线能拖（v0.3 M51，boardSplits.ts），每台设备各记各的；
 * 拖宽灵感后格子照旧不窄于 208px，放不下就横着滚。只有一排时没有上下的分界线。
 * 事项池视图和组合视图的左边都用它（只能在 BoardDnd 里面用）；手机上是按池子分页（PoolsPage）。
 * 卡片能拖到别的池子（换池），组合视图里还能拖进今天、明天。
 * 事项池视图里列头的池子名能点，进这个池子自己的一页（v0.5 1.6，PoolPage）；组合视图里不能。
 */
export function PoolBoard({
  today,
  settings,
  scheduleItems,
  scrollKey,
  className,
  style,
  onOpenPool,
  dragRecurring = false,
}: Props) {
  const query = usePoolItems();
  const layout = useBoardColumns();
  const splits = useBoardSplits();
  const gridRef = useRef<HTMLDivElement>(null);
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
  const column = (pool: Pool, className: string, style?: CSSProperties) => (
    <PoolColumn
      key={pool}
      pool={pool}
      today={today}
      settings={settings}
      items={query.data}
      scheduleItems={scheduleItems}
      scrollKey={`${scrollKey}:${pool}`}
      className={className}
      style={style}
      onOpenPool={onOpenPool}
    />
  );
  const grid = visibleGrid(layout);
  const shape = gridShape(grid.length);
  const twoRows = shape.rows === 2;
  const showIdea = !isHidden(layout, "idea");
  // 两排时中间一行是分界线；比例乘 100 写成 fr，两个加起来是 100（加起来不到 1 时占不满）
  const top = splits.rows * 100;
  const gridRows = twoRows
    ? `minmax(0, ${top}fr) ${SPLITTER_SIZE.rows}px minmax(0, ${100 - top}fr)`
    : "minmax(0, 1fr)";
  // 两排加起来的高度（不含分界线），拖动、按键时换算比例
  const measureRows = () =>
    (gridRef.current?.getBoundingClientRect().height ?? 0) - SPLITTER_SIZE.rows;
  return (
    <Board className={className} style={style} scrollKey={scrollKey}>
      {/* 右边的格子都隐藏了时，灵感不用挤在一条窄列里，也没有分界线 */}
      {showIdea &&
        (grid.length > 0
          ? column("idea", "", { width: splits.idea })
          : column("idea", "w-full max-w-xl"))}
      {showIdea && grid.length > 0 && (
        // 占掉两边的间距（-mx-3），分界线落在原来那道空里，灵感和格子之间还是 12px
        <BoardSplitter
          id="idea"
          value={splits.idea}
          className="-mx-3"
          style={{ width: SPLITTER_SIZE.idea }}
        />
      )}
      {grid.length > 0 && (
        <div
          ref={gridRef}
          className="grid flex-1 gap-x-3"
          style={{
            gridTemplateColumns: `repeat(${shape.columns}, minmax(13rem, 1fr))`,
            gridTemplateRows: gridRows,
          }}
        >
          {grid.map((id, index) => {
            // 两排时第一排在第 1 行，第二排在第 3 行（第 2 行是分界线）
            const place = {
              gridRow: twoRows && index >= shape.columns ? 3 : 1,
            };
            return id === "recurring" ? (
              <RecurringColumn
                key={id}
                today={today}
                settings={settings}
                scheduleItems={scheduleItems}
                scrollKey={`${scrollKey}:recurring`}
                className="min-h-0"
                style={place}
                onOpen={onOpenPool && (() => onOpenPool(RECURRING_TAB))}
                draggable={dragRecurring}
              />
            ) : (
              column(id, "min-h-0", place)
            );
          })}
          {twoRows && (
            <BoardSplitter
              id="rows"
              value={splits.rows}
              measure={measureRows}
              style={{ gridRow: 2, gridColumn: "1 / -1" }}
            />
          )}
        </div>
      )}
    </Board>
  );
}

/**
 * 看板里的一个池子。添加表单平时收着，点列头的“+”展开，加完就收起（v0.5 1.2；原来不收，用下来多是一次加一条）。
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
  style,
  onOpenPool,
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
      style={style}
      id={poolColumnId(pool)}
      onOpen={onOpenPool && (() => onOpenPool(pool))}
      openLabel={copy.board.page.open(name)}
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
              onAdded={() => setAdding(false)}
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
