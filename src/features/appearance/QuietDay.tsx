import { useEffect, type ReactNode } from "react";
import { useRestoredWindowScroll } from "@/hooks/useRestoredScroll";
import { useFirstEventDate } from "@/data/queries";
import type { Design } from "@/lib/theme";
import type { Screen } from "@/features/home/views";
import { addDays } from "@/domain/dates";
import { BoardDnd } from "@/features/drag/BoardDnd";
import { QuietList } from "./QuietList";
import { useSwipe } from "./useSwipe";
import type { TaskContext } from "./QuietTask";
import { CalendarButton, Turns, DayHeading, type Days } from "./DayNav";
import { copy } from "@/copy";
import { weekLabel, dateName, shortLabel } from "./dayLabels";
import { FlickDesk } from "./FlickDesk";

interface Props extends TaskContext {
  design: Design;
  date: string;
  onDayChange: (d: string) => void;
  review: () => void;
  go: (view: Screen) => void;
}
function DayPanel({
  days,
  swipable,
  children,
}: {
  days: Days;
  swipable: boolean;
  children: ReactNode;
}) {
  const swipe = useSwipe((d) => {
    const next = addDays(days.date, d);
    if (next >= days.first) days.change(next);
  });
  return (
    <div className="q-panel" {...(swipable ? swipe : {})}>
      {children}
    </div>
  );
}
function InkHeading({ days }: { days: Days }) {
  const { date, today } = days;
  const label = dateName(date, today);
  return (
    <header className="ink-heading">
      <div className="ink-stamp">
        <h1>{weekLabel(date)}</h1>
        <CalendarButton
          {...days}
          text={copy.dates.yearAndDay(date.slice(0, 4), shortLabel(date))}
        />
      </div>
      <div className="ink-jump">
        {date === today && <span>{label}</span>}
        <Turns {...days} />
      </div>
    </header>
  );
}

export function QuietDay({
  design,
  today,
  date,
  onDayChange,
  settings,
  items,
  review,
  go,
}: Props) {
  const earliest = useFirstEventDate().data ?? today;
  const first = earliest > today ? today : earliest;
  useRestoredWindowScroll("day:" + design + ":" + date, true);
  const change = (d: string) => {
    if (d === date) return;
    onDayChange(d);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const days = { today, date, first, change };
  useEffect(() => {
    function arrow(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.shiftKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.isComposing ||
        document.querySelector(
          "[role=dialog], [data-slot=popover-content],.is-editing",
        ) ||
        !(e.target instanceof HTMLElement) ||
        e.target.closest(
          "input,select,textarea,[contenteditable],[role=grid],[role=slider]",
        )
      )
        return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const next = addDays(date, e.key === "ArrowLeft" ? -1 : 1);
        if (next >= first) change(next);
      }
    }
    window.addEventListener("keydown", arrow);
    return () => window.removeEventListener("keydown", arrow);
  });
  const context = { items, settings, today };
  const list = (
    <DayPanel
      key={date}
      days={days}
      swipable={design === "page" || design === "ink"}
    >
      <QuietList
        context={context}
        date={date}
        review={review}
        change={change}
        design={design}
      />
    </DayPanel>
  );
  return (
    <main className={"q-day layout-" + design} key={design}>
      <BoardDnd
        settings={settings}
        today={today}
        scheduleItems={items}
        withinList
      >
        {design === "flick" ? (
          <FlickDesk days={days} context={context} go={go}>
            {list}
          </FlickDesk>
        ) : (
          <>
            {design === "ink" ? (
              <InkHeading days={days} />
            ) : (
              <DayHeading {...days} />
            )}
            {list}
          </>
        )}
      </BoardDnd>
    </main>
  );
}
