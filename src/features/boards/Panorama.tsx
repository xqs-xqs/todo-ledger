import {
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import type { Dragged } from "@/features/drag/lists";
import { useDndMonitor } from "@dnd-kit/core";
import { Amount, DropKey } from "./Controls";
import { Columns3, Ellipsis, Plus, Moon } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import { useComposer } from "@/features/appearance/composer";
import { reviewRemaining } from "@/domain/review";
import { BoardSplitter } from "@/features/pools/BoardSplitter";
import { ColumnsDialog } from "@/features/pools/ColumnsDialog";
import { useBoardSplits } from "@/features/pools/useBoardSplits";
import { useElementWidth } from "@/hooks/useElementWidth";
import { useWideScreen } from "@/hooks/useWideScreen";
import type { Board, Section } from "./model";
import { Lane } from "./Lane";
import { fitBoard } from "./fit";
import { gridShape } from "@/features/pools/boardColumns";

export function Panorama({ board }: { board: Board }) {
  const { view, days, pools } = board;
  const desktop = useWideScreen(960);
  const group = (s: Section) => <Lane key={s.id} board={board} s={s} />;
  return (
    <>
      <BoardTitle board={board} />
      {view === "week" ? (
        <div className="seven-days">{days.map(group)}</div>
      ) : desktop ? (
        <Desk board={board} />
      ) : board.wide && view === "combo" ? (
        <TabletCombo board={board} />
      ) : (
        <div className="small-board">
          {view === "combo" && (
            <>
              <div className="day-pair">{days.map(group)}</div>
              <PhoneTargets days={days} />
            </>
          )}
          <div className="small-pools">{pools.map(group)}</div>
        </div>
      )}
    </>
  );
}

// 竖屏平板将较长的灵感放在今明两天旁边，让下面的十个池子仍能排成两行。
function TabletCombo({ board }: { board: Board }) {
  const { days, pools } = board;
  const idea = pools.find((s) => s.id === "idea");
  const others = pools.filter((s) => s !== idea);
  const { columns, rows } = gridShape(others.length);
  const group = (s: Section) => <Lane key={s.id} board={board} s={s} />;
  return (
    <div className="small-board tablet-combo">
      <div className="tablet-top" data-idea={Boolean(idea)}>
        {idea && group(idea)}
        {days.map(group)}
      </div>
      {others.length > 0 && (
        <div
          className="small-pools"
          style={{
            flexGrow: rows,
            gridTemplateColumns: "repeat(" + columns + ", minmax(0,1fr))",
          }}
        >
          {others.map(group)}
        </div>
      )}
    </div>
  );
}

// 从下方的池子安排时，手指不用一直拖到页面开头。开始拖动时选远离手指的一边，
// 落点固定到松手为止，避免自动滚动时突然挡住正在操作的条目。
function PhoneTargets({ days }: { days: Section[] }) {
  const [edge, setEdge] = useState<"top" | "bottom" | null>(null);
  useDndMonitor({
    onDragStart({ active, activatorEvent }) {
      const pair = document.querySelector(".panorama .day-pair");
      if (
        !pair ||
        pair.getBoundingClientRect().bottom > 90 ||
        (active.data.current as Dragged | undefined)?.from.kind === "day"
      )
        return;
      const y =
        activatorEvent instanceof MouseEvent
          ? activatorEvent.clientY
          : (activatorEvent as TouchEvent).changedTouches?.[0]?.clientY;
      setEdge((y ?? 0) < window.innerHeight / 2 ? "bottom" : "top");
    },
    onDragCancel() {
      setEdge(null);
    },
    onDragEnd() {
      setEdge(null);
    },
  });
  if (!edge) return null;
  return (
    <div
      className="transfer-tray"
      data-edge={edge}
      role="group"
      aria-label={copy.overview.transfer}
    >
      {days.map((s) => (
        <DropKey
          key={s.id}
          s={s}

          choose={() =>
            document
              .querySelector<HTMLElement>('[data-section="' + s.id + '"]')
              ?.scrollIntoView({ block: "start" })
          }
        >
          <span>{s.title}</span>
          <Amount s={s} />
        </DropKey>
      ))}
    </div>
  );
}

function watchPointer(notify: () => void) {
  const mode = window.matchMedia("(pointer: coarse)");
  mode.addEventListener("change", notify);
  return () => mode.removeEventListener("change", notify);
}
function Desk({ board }: { board: Board }) {
  const { view, pools, days } = board;
  const [measure, width] = useElementWidth();
  const grid = useRef<HTMLDivElement>(null);
  const splits = useBoardSplits();
  const idea = pools.find((s) => s.id === "idea");
  const cells = pools.filter((s) => s !== idea);
  const combo = view === "combo";
  const touch = useSyncExternalStore(
    watchPointer,
    () => window.matchMedia("(pointer: coarse)").matches,
    () => false,
  );
  const fit = fitBoard(
    width ?? window.innerWidth - 60,
    Boolean(idea),
    cells.length,
    combo,
    splits,
    touch,
  );
  const { gap, columns, rows, tracks } = fit;
  const two = rows === 2;
  const group = (s: Section) => <Lane key={s.id} board={board} s={s} />;
  const style = {
    "--gap": gap + "px",
    gridTemplateColumns: tracks,
  } as CSSProperties;
  return (
    <div className="full-board" ref={measure} style={style}>
      {idea && group(idea)}
      {idea && columns > 0 && (
        <BoardSplitter
          id="idea"
          value={fit.ideaValue}
          scale={fit.ideaScale}
          room={fit.ideaRoom}
        />
      )}
      {columns > 0 && (
        <div
          ref={grid}
          className="pool-cells"
          data-columns={columns}
          style={{
            gridTemplateColumns: "repeat(" + columns + ", minmax(0,1fr))",
            gridTemplateRows: two
              ? "minmax(0," +
                splits.rows * 100 +
                "fr) " +
                gap +
                "px minmax(0," +
                (1 - splits.rows) * 100 +
                "fr)"
              : "minmax(0,1fr)",
          }}
        >
          {cells.map(group)}
          {two && (
            <BoardSplitter
              id="rows"
              value={splits.rows}
              measure={() => (grid.current?.clientHeight ?? 0) - gap}
              style={{ gridColumn: "1 / -1", gridRow: 2 }}
            />
          )}
        </div>
      )}
      {combo && (
        <>
          <BoardSplitter
            id="combo"
            value={fit.dayValue}
            room={fit.dayRoom}
            scale={fit.dayScale}
            movement={(fit.dayScale * fit.dayColumns) / 2}
          />
          <div className="day-pair" data-stack={fit.dayColumns === 1}>
            {days.map(group)}
          </div>
        </>
      )}
    </div>
  );
}

function BoardTitle({ board }: { board: Board }) {
  const { view, days, pools, items, pooled, today, settings } = board;
  const compose = useComposer();
  const offline = useOffline();
  const [menu, setMenu] = useState(false);
  const [columns, setColumns] = useState(false);
  const count = reviewRemaining(items, pooled, today, settings);
  const relevant = view === "week" ? days : pools.filter((s) => s.list);
  const total = relevant.reduce((n, s) => n + s.count, 0);
  const first = days[0]!,
    last = days[days.length - 1]!;
  const range =
    first.label +
    " – " +
    (first.id.slice(0, 7) === last.id.slice(0, 7)
      ? copy.overview.day(Number(last.id.slice(-2)))
      : last.label);
  const label =
    view === "week"
      ? range
      : view === "combo"
        ? first.label + " · " + last.label
        : copy.overview.items(total);
  return (
    <header className="board-title">
      <div className="board-stamp">
        <h1>{view === "week" ? copy.scheduleModes.week : copy.views[view]}</h1>
        <span>{label}</span>
        {view === "week" && (
          <span className="week-total">{copy.overview.pending(total)}</span>
        )}
      </div>
      <div className="board-tools">
        {view !== "week" && (
          <button
            className="board-config"
            title={copy.overview.organize}
            aria-label={copy.overview.organize}
            onClick={() => setColumns(true)}
          >
            <Columns3 />
            <span>{copy.overview.organize}</span>
          </button>
        )}
        {view !== "pools" && (
          <button
            className="board-review"
            disabled={offline}
            onClick={() => board.go("review")}
          >
            <Moon />
            {copy.review.title}
            {count > 0 && <span>{count}</span>}
          </button>
        )}
        <Popover open={menu} onOpenChange={setMenu}>
          <PopoverTrigger
            className="q-icon book-tools"
            title={copy.overview.options}
            aria-label={copy.overview.options}
          >
            <Ellipsis />
          </PopoverTrigger>
          <PopoverContent
            className="nav-sheet book-options"
            align="end"
            collisionPadding={12}
          >
            <button
              className="nav-item"
              onClick={() => {
                setMenu(false);
                compose(today);
              }}
            >
              <Plus />
              {copy.composer.add}
            </button>
            {view === "pools" && (
              <button
                className="nav-item"
                disabled={offline}
                onClick={() => board.go("review")}
              >
                <Moon />
                {copy.review.title}
                {count > 0 && <span>{count}</span>}
              </button>
            )}
          </PopoverContent>
        </Popover>
      </div>
      {columns && <ColumnsDialog onClose={() => setColumns(false)} grouped />}
    </header>
  );
}
