import { useOffline } from "@/data/offline";
import { useComposer } from "./composer";
import { useEffect, useRef } from "react";
import { ChevronDown, ChevronRight, Moon, Plus } from "lucide-react";
import {
  dayList,
  dueSoonList,
  todayList,
  upcomingByDate,
} from "@/domain/today";
import type { ListRef } from "@/domain/order";
import type { Item } from "@/domain/types";
import {
  useArranged,
  useDraggableCard,
  useDropColumn,
} from "@/features/drag/hooks";
import type { Design } from "@/lib/theme";
import { RuleSortButton } from "@/features/drag/RuleSortButton";
import { useRestoredState } from "@/hooks/useRestoredState";
import { InkEntry } from "./InkEntry";

import { SortableList } from "@/features/drag/SortableList";
import { PastDayList } from "@/features/today/PastDayList";
import { NewTaskForm } from "@/features/today/NewTaskForm";
import { formatPickedDate } from "@/lib/format";
import { copy } from "@/copy";
import { QuietTask, type TaskContext } from "./QuietTask";

export function SortableTask({
  onBoard,
  flick,
  item,
  list,
  context,
}: {
  item: Item;
  flick?: boolean;
  onBoard?: boolean;
  list: ListRef;
  context: TaskContext;
}) {
  const drag = useDraggableCard(item, list);
  return (
    <QuietTask
      {...context}
      item={item}
      drag={drag}
      flick={flick}
      onBoard={onBoard}
    />
  );
}
function Entry({
  date,
  context,
  dates,
}: {
  date: string;
  context: TaskContext;
  dates: boolean;
}) {
  const compose = useComposer();
  const more = () => {
    show(false);
    compose(date);
  };
  const [quick, show] = useRestoredState(
    "day-entry:" + date,
    false,
    (v): v is boolean => typeof v === "boolean",
  );
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!quick) return;
    function close() {
      show(false);
    }
    function away(e: MouseEvent) {
      if (
        e.target instanceof Element &&
        !holder.current?.contains(e.target) &&
        !e.target.closest(
          "[data-sonner-toaster], [data-slot=popover-content], [role=dialog]",
        )
      )
        close();
    }
    // 等手指松开再收起。按下时就缩短页面，会把刚点的日期或按钮挪出手指下方。
    document.addEventListener("click", away, true);
    return () => {
      document.removeEventListener("click", away, true);
    };
  }, [quick, show]);
  return (
    <div className={dates ? "q-entry flick-compose" : "q-entry"} ref={holder}>
      {quick ? (
        <NewTaskForm
          initialDate={date}
          {...context}
          compact={{ cancel: () => show(false), details: more, dates }}
          onAdded={() => {
            const input = holder.current?.querySelector("input");
            input?.focus({ preventScroll: true });
            requestAnimationFrame(() =>
              input?.scrollIntoView({ block: "nearest" }),
            );
          }}
        />
      ) : (
        <button className="add-line" onClick={() => show(true)}>
          <Plus />
          <span>{copy.agenda.add}</span>
        </button>
      )}
    </div>
  );
}
interface ListProps {
  context: TaskContext;
  date: string;
  review: () => void;
  change: (date: string) => void;
  design: Design;
  sideCalendar: boolean;
}
export function QuietList(props: ListProps) {
  const { date, context } = props;
  if (date < context.today)
    return (
      <section className="q-past">
        <p className="past-hint">{copy.agenda.past}</p>
        <PastDayList
          date={date}
          today={context.today}
          settings={context.settings}
        />
      </section>
    );
  return <LiveList {...props} key={date} />;
}
function LiveList({
  date,
  context,
  design,
  review,
  change,
  sideCalendar,
}: ListProps) {
  const { today, items } = context;
  const list: ListRef = { kind: "day", date };
  const isToday = today === date;
  const { pending, done } = todayList(items, today);
  const rows = useArranged(list, isToday ? pending : dayList(items, date));
  const { ref, verdict } = useDropColumn(list);
  return (
    <section
      className="q-list"
      data-date={date}
      data-primary
      data-drop={verdict}
      ref={ref}
    >
      <RuleSortButton variant="text" list={list} items={items} />
      {rows.length > 0 ? (
        <SortableList list={list} items={rows}>
          <ul className="q-rows">
            {rows.map((item) => (
              <SortableTask
                context={context}
                list={list}
                key={item.id}
                item={item}
                flick={design === "flick"}
              />
            ))}
          </ul>
        </SortableList>
      ) : (
        <div role="status" className="q-empty">
          {isToday && done.length ? copy.agenda.allDone : copy.agenda.empty}
        </div>
      )}
      {design === "ink" ? (
        <InkEntry context={context} date={date} />
      ) : (
        <Entry date={date} context={context} dates={design === "flick"} />
      )}
      {isToday && (
        <DayFooter
          context={context}
          review={review}
          change={change}
          sideCalendar={sideCalendar}
        />
      )}
    </section>
  );
}
function DayFooter({
  context,
  review,
  change,
  sideCalendar,
}: Pick<ListProps, "context" | "review" | "change" | "sideCalendar">) {
  const { today, items, settings } = context;
  const offline = useOffline();
  const { done } = todayList(items, today);
  type Pane = "done" | "due" | "later" | null;
  const [pane, setPane] = useRestoredState<Pane>(
    "day-footer:" + today,
    null,
    (v): v is Pane =>
      v === null || v === "done" || v === "due" || v === "later",
  );
  const due = dueSoonList(items, today, settings.due_lead_days);
  const later = sideCalendar ? [] : upcomingByDate(items, today);
  const link = (key: NonNullable<typeof pane>, title: string, n?: number) => (
    <button
      aria-expanded={pane === key}
      data-show={key}
      onClick={(event) => {
        const opened = pane !== key;
        setPane(opened ? key : null);
        const toolbar = event.currentTarget.parentElement;
        if (opened)
          requestAnimationFrame(() => {
            if (!toolbar?.isConnected) return;
            const r = toolbar.getBoundingClientRect();
            const needed = 210;
            if (r.bottom + needed > window.innerHeight)
              window.scrollBy({
                top: Math.min(
                  r.top - 36,
                  r.bottom + needed - window.innerHeight,
                ),
                behavior: matchMedia("(prefers-reduced-motion:reduce)").matches
                  ? "instant"
                  : "smooth",
              });
          });
      }}
    >
      {title}
      {n !== undefined && <span>{n}</span>}
      <ChevronDown />
    </button>
  );
  return (
    <div className="q-under">
      <div className="q-folds">
        {done.length > 0 && link("done", copy.today.doneHeading, done.length)}
        {due.length > 0 && link("due", copy.today.dueSoonHeading, due.length)}
        {later.length > 0 && link("later", copy.agenda.later)}
        <button
          className="wrap-up"
          aria-label={copy.agenda.review}
          title={copy.agenda.review}
          disabled={offline}
          onClick={review}
        >
          <Moon />
          <span>{copy.review.title}</span>
        </button>
      </div>
      {pane === "later" && !sideCalendar && (
        <ul className="q-later">
          {later.map((group) => (
            <li key={group.date}>
              <button onClick={() => change(group.date)}>
                <time dateTime={group.date}>
                  {formatPickedDate(group.date, today)}
                  <small>
                    {copy.today.dayQuota(
                      group.items.length,
                      settings.daily_limit,
                    )}
                  </small>
                </time>
                <span>{group.items.map((i) => i.title).join("、")}</span>
                <ChevronRight />
              </button>
            </li>
          ))}
        </ul>
      )}
      {pane && pane !== "later" && (
        <ul className="q-deck" key={pane}>
          {(pane === "done" ? done : due).map((item) => (
            <QuietTask key={item.id} item={item} {...context} />
          ))}
        </ul>
      )}
    </div>
  );
}
