import { ChevronLeft, ChevronRight } from "lucide-react";
import { DatePicker } from "@/components/date-picker";
import { dateName, shortLabel } from "./dayLabels";
import { copy } from "@/copy";
import { addDays, diffDays } from "@/domain/dates";

export type Days = {
  date: string;
  first: string;
  today: string;
  change: (date: string) => void;
};
export function CalendarButton({
  date,
  today,
  first,
  change,
  text,
}: { text?: string } & Days) {
  const regular = Math.abs(diffDays(today, date)) >= 3;
  const full =
    date.slice(0, 4) !== today.slice(0, 4)
      ? copy.dates.longWithYear(Number(date.slice(0, 4)), shortLabel(date))
      : shortLabel(date);
  return (
    <DatePicker
      className="q-date"
      collisionPadding={10}
      value={date}
      min={first}
      today={today}
      icon={false}
      labelText={text ?? (regular ? full : undefined)}
      onChange={change}
      aria-label={copy.agenda.pick}
    />
  );
}
export function Turns({ date, today, first, change }: Days) {
  return (
    <div className="q-turns">
      {date !== today && (
        <button className="q-return" onClick={() => change(today)}>
          {copy.scheduleModes.today}
        </button>
      )}
      <button
        aria-label={copy.pastDay.previous}
        title={copy.pastDay.previous}
        disabled={date <= first}
        className="q-icon prev-day"
        onClick={() => change(addDays(date, -1))}
      >
        <ChevronLeft />
      </button>
      <button
        aria-label={copy.pastDay.next}
        title={copy.pastDay.next}
        className="q-icon next-day"
        onClick={() => change(addDays(date, 1))}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
export function DayHeading(days: Days) {
  return (
    <div className="q-heading">
      <h1>{dateName(days.date, days.today)}</h1>
      <CalendarButton {...days} />
      <Turns {...days} />
    </div>
  );
}
