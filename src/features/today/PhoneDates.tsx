import { copy } from "@/copy";
import { weekday, type DateString } from "@/domain/dates";
import { countOnDay, isDayFull } from "@/domain/schedule";
import { formatPickedDate } from "@/lib/format";
import { weekDays } from "./week";

interface Props {
  today: DateString;
  items: Parameters<typeof countOnDay>[0];
  limit: number;
  busy: boolean;
  max?: DateString;
  current?: DateString;
  selected?: DateString;
  onPick: (date: DateString) => void;
}

// 和本周同一段七天。池子里直接安排，挪日期时只选中，仍要确认或交代原因。
export function PhoneDates({
  today,
  items,
  limit,
  busy,
  max,
  current,
  selected,
  onPick,
}: Props) {
  return (
    <div className="phone-dates">
      {weekDays(today).map((date, index) => {
        const label =
          [copy.schedule.today, copy.schedule.tomorrow][index] ??
          copy.dates.weekdays[weekday(date)];
        const count = countOnDay(items, date);
        const full = isDayFull(items, date, limit);
        const late = max !== undefined && date > max;
        const reason = late
          ? copy.schedule.afterDue
          : full
            ? copy.schedule.dayFull
            : null;
        const load = reason ?? copy.schedule.dayLoad(count, limit);
        return (
          <button
            key={date}
            type="button"
            disabled={busy || full || late || date === current}
            aria-pressed={
              selected === undefined ? undefined : selected === date
            }
            aria-label={[label, formatPickedDate(date, today), load].join(
              copy.task.separator,
            )}
            onClick={() => onPick(date)}
          >
            <span>{label}</span>
            <time dateTime={date}>{Number(date.slice(-2))}</time>
            <small>{reason ?? (index < 2 ? load : count + "/" + limit)}</small>
          </button>
        );
      })}
    </div>
  );
}
