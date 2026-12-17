import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";

import { copy } from "@/copy";
import { addDays } from "@/domain/dates";

import { useComposer } from "./composer";
import { dateName } from "./dayLabels";
import { CalendarButton, type Days } from "./DayNav";
import { useSwipe } from "./useSwipe";

export function FlickDesk({
  days,
  children,
}: {
  days: Days;
  children: ReactNode;
}) {
  const { today, date, change, first } = days;
  function turn(delta: number) {
    const next = addDays(date, delta);
    if (next >= first) change(next);
  }
  const swipe = useSwipe(turn);
  const compose = useComposer();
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
      {date < today && (
        <button className="add-line" onClick={() => compose(today)}>
          <Plus />
          {copy.agenda.addToday}
        </button>
      )}
    </>
  );
}
