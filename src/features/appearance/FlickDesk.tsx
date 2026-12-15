import { copy } from "@/copy";
import { useComposer } from "./composer";
import { useOffline } from "@/data/offline";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Layers,
  Moon,
  Plus,
  CalendarRange,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { NewTaskForm } from "@/features/today/NewTaskForm";
import type { Screen } from "@/features/home/views";
import { addDays } from "@/domain/dates";
import { dateName } from "./dayLabels";
import { CalendarButton, type Days } from "./DayNav";
import type { TaskContext } from "./QuietTask";
import { useSwipe } from "./useSwipe";

function Dock({
  days,
  context,
  go,
}: {
  days: Days;
  context: TaskContext;
  go: (page: Screen) => void;
}) {
  const compose = useComposer();
  const offline = useOffline();
  const [typing, writing] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const { date, change, today } = days;
  const target = date < today ? today : date;
  useEffect(() => {
    if (!typing) return;
    function hide(e: PointerEvent) {
      if (
        e.target instanceof Element &&
        !holder.current?.contains(e.target) &&
        !e.target.closest(
          "[role=dialog],[data-slot=popover-content],[data-sonner-toaster]",
        )
      )
        writing(false);
    }
    document.addEventListener("pointerdown", hide);
    return () => document.removeEventListener("pointerdown", hide);
  }, [typing]);
  function details() {
    writing(false);
    compose(target);
  }
  return (
    <div className="flick-bottom" ref={holder} data-typing={typing}>
      {typing ? (
        <div className="flick-compose">
          <NewTaskForm
            initialDate={target}
            {...context}
            compact={{ cancel: () => writing(false), details, dates: true }}
            onAdded={() =>
              holder.current
                ?.querySelector("input")
                ?.focus({ preventScroll: true })
            }
          />
        </div>
      ) : (
        <nav className="flick-dock" aria-label={copy.agenda.quick}>
          <button
            onClick={() => {
              change(today);
              window.scrollTo({ top: 0, behavior: "instant" });
            }}
            aria-current={date === today ? "date" : undefined}
          >
            <CalendarCheck2 />
            {copy.scheduleModes.today}
          </button>
          <button onClick={() => go("week")}>
            <CalendarRange />
            {copy.scheduleModes.week}
          </button>
          <button
            className="flick-add"
            data-quick-add
            aria-label={date < today ? copy.agenda.addToday : copy.agenda.add}
            title={copy.agenda.add + "  N"}
            onClick={() => writing(true)}
          >
            <Plus />
          </button>
          <button onClick={() => go("pools")}>
            <Layers />
            {copy.views.pools}
          </button>
          <button
            className="wrap-up"
            aria-label={copy.agenda.review}
            disabled={offline}
            onClick={() => go("review")}
          >
            <Moon />
            {copy.review.title}
          </button>
        </nav>
      )}
    </div>
  );
}

export function FlickDesk({
  days,
  context,
  go,
  children,
}: {
  days: Days;
  context: TaskContext;
  go: (page: Screen) => void;
  children: ReactNode;
}) {
  const { today, date, change, first } = days;
  function turn(delta: number) {
    const next = addDays(date, delta);
    if (next >= first) change(next);
  }
  const swipe = useSwipe(turn);
  return (
    <>
      <header className="flick-heading" {...swipe}>
        <button
          className="q-icon prev-day"
          aria-label={copy.pastDay.previous}
          disabled={date <= first}
          onClick={() => turn(-1)}
        >
          <ChevronLeft />
        </button>
        <div>
          <h1>{dateName(date, today)}</h1>
          <CalendarButton {...days} />
        </div>
        <button
          className="q-icon next-day"
          aria-label={copy.pastDay.next}
          onClick={() => turn(1)}
        >
          <ChevronRight />
        </button>
      </header>
      {children}
      <Dock key={"dock-" + date} days={days} context={context} go={go} />
    </>
  );
}
