import { BoardColumn, ColumnEmpty } from "@/components/board";
import { copy } from "@/copy";
import { addDays, type DateString } from "@/domain/dates";
import { countOnDay } from "@/domain/schedule";
import { dayList, todayList } from "@/domain/today";
import type { Item, Settings } from "@/domain/types";
import { formatLongDate } from "@/lib/format";

import { TaskCard } from "./TaskCard";

interface Props {
  date: DateString;
  today: DateString;
  settings: Settings;
  /** 日程里的任务（主页取好的），也用来数名额 */
  items: readonly Item[];
  className?: string;
}

/**
 * 看板里的一天：列头写日期和已排几条（满了标红），下面是那天要做的。
 * 今天这一列和今天列表一样，下面还有今天做完的，误勾了可以取消。
 */
export function DayColumn({ date, today, settings, items, className }: Props) {
  const { pending, done } =
    date === today
      ? todayList(items, today)
      : { pending: dayList(items, date), done: [] };
  const count = countOnDay(items, date);
  const limit = settings.daily_limit;
  const card = { today, settings, items };

  return (
    <BoardColumn
      title={formatLongDate(date)}
      badge={dayBadge(date, today)}
      count={copy.board.count(count, limit)}
      full={count >= limit}
      className={className}
    >
      {pending.length === 0 && done.length === 0 && (
        <ColumnEmpty text={copy.board.noTasks} />
      )}
      <ul className="space-y-2">
        {pending.map((item) => (
          <TaskCard key={item.id} item={item} {...card} />
        ))}
      </ul>
      {done.length > 0 && (
        <section className="space-y-2 pt-2">
          <h3 className="text-muted-foreground px-1 text-xs">
            {copy.today.doneHeading}
          </h3>
          <ul className="space-y-2">
            {done.map((item) => (
              <TaskCard key={item.id} item={item} {...card} />
            ))}
          </ul>
        </section>
      )}
    </BoardColumn>
  );
}

function dayBadge(date: DateString, today: DateString): string | undefined {
  if (date === today) return copy.board.today;
  if (date === addDays(today, 1)) return copy.board.tomorrow;
  return undefined;
}
