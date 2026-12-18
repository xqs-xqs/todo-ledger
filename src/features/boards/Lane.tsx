import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import { useComposer } from "@/features/appearance/composer";
import { useState, useRef, type ReactNode } from "react";
import { ChevronDown, LayoutGrid, Plus } from "lucide-react";
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogContent,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import { poolList } from "@/domain/pools";
import { dayList, todayList } from "@/domain/today";
import { RuleSortButton } from "@/features/drag/RuleSortButton";
import { useArranged, useDropColumn } from "@/features/drag/hooks";
import { SortableList } from "@/features/drag/SortableList";
import type { ListRef } from "@/features/drag/lists";
import { NewRecurringForm } from "@/features/recurring/NewRecurringForm";
import { RecurringList } from "@/features/recurring/RecurringList";
import { NewTaskForm } from "@/features/today/NewTaskForm";
import { useRestoredScroll } from "@/hooks/useRestoredScroll";
import { useWideScreen } from "@/hooks/useWideScreen";
import { InkEntry } from "@/features/appearance/InkEntry";
import { SortableTask } from "@/features/appearance/QuietList";
import { QuietTask } from "@/features/appearance/QuietTask";
import { Amount, Ring } from "./Controls";
import { PoolLine } from "./PoolLine";
import { PoolEntry } from "./PoolEntry";
import {
  describe,
  isFull,
  ratio,
  weekdayName,
  type Board,
  type Section,
} from "./model";

interface Props {
  s: Section;
  board: Board;
}

export function Lane({ s, board }: Props) {
  return s.list ? (
    <Live s={s} list={s.list} board={board} />
  ) : (
    <Recurring s={s} board={board} />
  );
}

function Heading({
  s,
  board,
  add,
}: {
  s: Section;
  board: Board;
  add: ReactNode;
}) {
  const day = s.list?.kind === "day",
    today = s.id === board.today;
  const tab = !s.list
    ? "recurring"
    : s.list.kind === "pool"
      ? s.list.pool
      : null;
  const date = Number(s.id.slice(5, 7)) + "/" + Number(s.id.slice(-2));
  const name =
    tab && board.view === "pools" ? (
      <button
        title={copy.overview.open(s.title)}
        onClick={() => board.openPool(tab)}
      >
        {s.title}
      </button>
    ) : (
      s.title
    );
  return (
    <header className="lane-head">
      {day ? (
        <h2
          aria-label={
            s.label +
            " " +
            weekdayName(s.id) +
            (today ? " " + copy.schedule.today : "")
          }
        >
          <span className="date-name">{s.title}</span>
          <time dateTime={s.id}>{date}</time>
          <span className="date-weekday">
            {s.title !== weekdayName(s.id) && weekdayName(s.id)}
          </span>
        </h2>
      ) : (
        <h2>{name}</h2>
      )}
      <div
        className="lane-capacity"
        title={describe(s)}
        data-caption={day ? copy.overview.planned : undefined}
      >
        {board.style === "flick" && <Ring s={s} />}
        <Amount s={s} />
      </div>
      <div className="lane-actions">
        {s.list && (
          <RuleSortButton
            list={s.list}
            items={day ? board.items : board.pooled}
          />
        )}
        {!board.wide && !day && (
          <button
            type="button"
            className="back-to-pools"
            aria-label={copy.overview.backToIndex}
            onClick={() => {
              document
                .getElementById("pool-index")
                ?.focus({ preventScroll: true });
              window.scrollTo({ top: 0, behavior: "instant" });
            }}
          >
            <LayoutGrid aria-hidden />
          </button>
        )}
        {add}
      </div>
      {board.style === "ink" && (
        <span className="head-rule" aria-hidden>
          <i style={{ width: ratio(s) * 100 + "%" }} />
        </span>
      )}
    </header>
  );
}

function LaneScroll({ s, board, children }: Props & { children: ReactNode }) {
  const scroll = useRestoredScroll(
    board.wide ? "wide:" + board.view + ":" + s.id : null,
  );
  return (
    <div ref={scroll} className="lane-scroll">
      {children}
    </div>
  );
}

function Live({ s, board, list }: Props & { list: ListRef }) {
  const { items, today, pooled, settings, style } = board;
  const ctx = { items, today, settings };
  const compose = useComposer();
  const { ref, verdict } = useDropColumn(list);
  const pool = list.kind === "pool" ? list.pool : null;
  const date = list.kind === "day" ? list.date : null;
  const { pending, done } =
    date === today
      ? todayList(items, today)
      : { pending: date ? dayList(items, date) : [], done: [] };
  const rows = useArranged(list, pool ? poolList(pooled, pool) : pending);
  const [showDone, setDone] = useState(true);
  const [writing, write] = useState(false);
  const desktop = useWideScreen(960);
  const notebook = pool === "idea" && board.wide && desktop;
  const root = useRef<HTMLElement | null>(null);
  const label = date
    ? copy.overview.addDay(s.title)
    : copy.overview.addPool(s.title);
  const detailed = () => {
    write(false);
    if (date) compose(date);
  };
  function start() {
    if (notebook) {
      const input = root.current?.querySelector<HTMLElement>("[data-writing]");
      input?.focus({ preventScroll: true });
      input?.scrollIntoView({ block: "nearest" });
    } else write(true);
  }
  const addProps = {
    "aria-label": label,
    "data-group-add": "",
    title: label,
    className: "lane-add",
  };
  const add = notebook ? (
    <button {...addProps} onClick={start}>
      <Plus />
    </button>
  ) : (
    <Popover open={writing} onOpenChange={write}>
      <PopoverTrigger {...addProps}>
        <Plus />
      </PopoverTrigger>
      <PopoverContent
        className="lane-compose"
        sideOffset={6}
        align="start"
        collisionPadding={12}
        onOpenAutoFocus={(e) => {
          const input = (e.target as HTMLElement)?.querySelector<HTMLElement>(
            "textarea, input",
          );
          if (input) {
            e.preventDefault();
            input.focus({ preventScroll: true });
          }
        }}
        onKeyDownCapture={(e) => {
          if (
            e.key === "Escape" &&
            e.currentTarget.contains(e.target as Node) &&
            !e.nativeEvent.isComposing
          )
            write(false);
        }}
        aria-label={label}
      >
        <h3>
          {s.title}
          {date ? " · " + s.label : ""}
        </h3>
        {pool && (
          <PoolEntry
            board={board}
            pool={pool}
            close={() => write(false)}
            autoFocus
          />
        )}
        {date &&
          (style === "ink" ? (
            <InkEntry context={ctx} date={date} />
          ) : (
            <NewTaskForm
              {...ctx}
              initialDate={date}
              compact={{ cancel: () => write(false), details: detailed }}
              onAdded={() => write(false)}
            />
          ))}
      </PopoverContent>
    </Popover>
  );
  return (
    <section
      className="look-lane"
      ref={(el) => {
        ref(el);
        root.current = el;
      }}
      id={board.wide ? undefined : "section-" + s.id}
      tabIndex={board.wide ? undefined : -1}
      data-section={s.id}
      data-kind={list.kind}
      data-today={date === today || undefined}
      data-drop={verdict}
      data-full={isFull(s) || undefined}
      aria-label={describe(s)}
    >
      <Heading s={s} board={board} add={add} />
      <LaneScroll s={s} board={board}>
        {notebook && <PoolEntry pool="idea" board={board} />}
        {rows.length > 0 ? (
          <SortableList list={list} items={rows}>
            <ul className="q-rows">
              {rows.map((item) =>
                pool ? (
                  <PoolLine key={item.id} board={board} item={item} />
                ) : (
                  <SortableTask
                    key={item.id}
                    context={ctx}
                    list={list}
                    item={item}
                    flick={style === "flick"}
                    onBoard
                  />
                ),
              )}
            </ul>
          </SortableList>
        ) : (
          board.wide &&
          !notebook && (
            <button className="lane-empty" onClick={start}>
              {done.length
                ? copy.overview.done
                : date
                  ? copy.overview.emptyDay
                  : copy.overview.emptyPool}
            </button>
          )
        )}
        {!!done.length && (
          <div className="lane-done">
            <button onClick={() => setDone(!showDone)} aria-expanded={showDone}>
              {copy.today.doneHeading} {done.length}
              <ChevronDown />
            </button>
            {showDone && (
              <ul className="q-rows">
                {done.map((item) => (
                  <QuietTask key={item.id} item={item} {...ctx} />
                ))}
              </ul>
            )}
          </div>
        )}
      </LaneScroll>
    </section>
  );
}

function Recurring({ s, board }: Props) {
  const [creating, create] = useState(false);
  const offline = useOffline();
  const { today, items, settings, recurring, view } = board;
  const add = (
    <button
      className="lane-add"
      data-group-add=""
      title={copy.overview.addRecurring}
      disabled={offline}
      aria-label={copy.overview.addRecurring}
      onClick={() => create(true)}
    >
      <Plus />
    </button>
  );
  return (
    <section
      className="look-lane"
      id={board.wide ? undefined : "section-" + s.id}
      tabIndex={board.wide ? undefined : -1}
      data-section={s.id}
      data-kind="recurring"
      aria-label={describe(s)}
    >
      <Heading s={s} board={board} add={add} />
      <LaneScroll s={s} board={board}>
        <RecurringList
          compact={board.wide}
          recurring={recurring}
          scheduleItems={items}
          settings={settings}
          today={today}
          draggable={view === "combo"}
          empty={
            board.wide && (
              <button
                className="lane-empty"
                disabled={offline}
                onClick={() => create(true)}
              >
                {copy.overview.emptyRecurring}
              </button>
            )
          }
        />
      </LaneScroll>
      {creating && (
        <Dialog open onOpenChange={create}>
          <DialogContent className="add-dialog">
            <DialogTitle>{copy.overview.addRecurring}</DialogTitle>
            <DialogDescription className="sr-only">
              {copy.overview.recurringHint}
            </DialogDescription>
            <NewRecurringForm
              settings={settings}
              today={today}
              draftKey="draft:recurring:board"
              onAdded={() => create(false)}
            />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
