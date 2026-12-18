import { ChevronRight, Plus } from "lucide-react";
import { useRef, type ReactNode } from "react";

import { Calendar } from "@/components/date-picker";
import { copy } from "@/copy";
import { addDays, diffDays, weekday } from "@/domain/dates";
import { todayList, upcomingByDate } from "@/domain/today";
import type { Item } from "@/domain/types";
import { WEEK_DAYS, weekDays } from "@/features/today/week";
import { formatPickedDate } from "@/lib/format";

import { CalendarButton, Turns, type Days } from "./DayNav";
import { useComposer } from "./composer";
import { dateName } from "./dayLabels";
import { useSwipe } from "./useSwipe";

interface Props {
  days: Days;
  items: readonly Item[];
  wide: boolean;
  children: ReactNode;
}

export function FlickDesk({ days, items, wide, children }: Props) {
  const { today, date, change, first } = days;
  const compose = useComposer();
  const swipe = useSwipe((step) => {
    const next = addDays(date, step);
    if (next >= first) change(next);
  });
  const later = upcomingByDate(items, today);
  const counts = new Map(
    later.map((group) => [group.date, group.items.length]),
  );
  const { pending } = todayList(items, today);
  if (pending.length) counts.set(today, pending.length);
  return (
    <div className="card-schedule">
      <div className="card-agenda">
        <header className="flick-heading" {...swipe}>
          <h1>{dateName(date, today)}</h1>
          {wide ? (
            <time dateTime={date}>{formatPickedDate(date, today)}</time>
          ) : (
            <CalendarButton {...days} />
          )}
          <Turns {...days} />
        </header>
        {!wide && <DayStrip days={days} counts={counts} />}
        {children}
        {date < today && (
          <button className="add-line" onClick={() => compose(today)}>
            <Plus />
            {copy.agenda.addToday}
          </button>
        )}
      </div>
      {wide && (
        <aside className="card-sidebar">
          <MonthPanel days={days} counts={counts} />
          {later.length > 0 && (
            <section className="card-upcoming">
              <h2>{copy.agenda.nextDays}</h2>
              <ul>
                {later.map((group) => (
                  <li key={group.date}>
                    <button
                      type="button"
                      onClick={() => change(group.date)}
                      aria-pressed={date === group.date}
                    >
                      <time dateTime={group.date}>
                        {formatPickedDate(group.date, today)}
                      </time>
                      <small>
                        {copy.agenda.pendingCount(group.items.length)}
                      </small>
                      <span>{group.items.map((i) => i.title).join("、")}</span>
                      <ChevronRight aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      )}
    </div>
  );
}

interface CalendarProps {
  days: Days;
  counts: ReadonlyMap<string, number>;
}

function MonthPanel({ days, counts }: CalendarProps) {
  const grid = useRef<HTMLDivElement>(null);
  const hints = new Map(
    Array.from(counts, ([day, n]) => [day, copy.agenda.pendingCount(n)]),
  );
  return (
    <section className="card-month" aria-label={copy.agenda.jumpDate}>
      <Calendar
        key={days.date}
        gridRef={grid}
        today={days.today}
        min={days.first}
        value={days.date}
        dayHints={hints}
        onPick={(date) => {
          const focused = grid.current?.contains(document.activeElement);
          days.change(date);
          if (focused)
            requestAnimationFrame(() => {
              grid.current
                ?.querySelector<HTMLButtonElement>(
                  'button[aria-pressed="true"]',
                )
                ?.focus({ preventScroll: true });
            });
        }}
      />
    </section>
  );
}

function DayStrip({ days, counts }: CalendarProps) {
  const { date, today, first, change } = days;
  // 与本周同样从今天起算。选了其他周的日期，整排跟着移动。
  const offset = Math.floor(diffDays(today, date) / WEEK_DAYS) * WEEK_DAYS;
  return (
    <nav className="card-dates" aria-label={copy.agenda.jumpDate}>
      {weekDays(addDays(today, offset)).map((day) => {
        const count = counts.get(day);
        return (
          <button
            key={day}
            type="button"
            onClick={() => change(day)}
            disabled={day < first}
            aria-pressed={day === date}
            aria-current={day === today ? "date" : undefined}
            aria-label={
              day < today
                ? formatPickedDate(day, today)
                : copy.agenda.dayHint(formatPickedDate(day, today), count ?? 0)
            }
            data-planned={count ? true : undefined}
          >
            <span>{copy.dates.weekdays[weekday(day)]}</span>
            <time dateTime={day}>{Number(day.slice(8))}</time>
          </button>
        );
      })}
    </nav>
  );
}
