import { useRef, useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { useHeatmapData } from "@/data/queries";
import { addDays, weekday, type DateString } from "@/domain/dates";
import {
  heatmap,
  heatmapRange,
  HEATMAP_WEEKS,
  type HeatLevel,
  type HeatmapDay,
  type HeatmapWeek,
} from "@/domain/heatmap";
import { formatLongDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Hint } from "./Hint";

interface Props {
  themed?: boolean;
  today: DateString;
  reportDay: number;
  /** 最早一条操作记录的所属日期；没有记录是 null，还在取是 undefined。这之前的格子不能点 */
  first: DateString | null | undefined;
  /** 下面的周报显示的是截至哪天的那一周：那一列下面画一道 */
  shownEnd: DateString;
  /** 点了一格：周报翻到那一周 */
  onPick: (date: DateString) => void;
}

/** 四档和留空各是什么颜色（主题变量在 src/styles/theme.css） */
const LEVEL_CLASS: Record<HeatLevel, string> = {
  0: "bg-muted",
  1: "bg-heat-1",
  2: "bg-heat-2",
  3: "bg-heat-3",
  4: "bg-heat-4",
};

/** 方向键挪几天：上下是前后一天，左右是前后一周 */
const ARROW_DAYS: Record<string, number> = {
  ArrowUp: -1,
  ArrowDown: 1,
  ArrowLeft: -7,
  ArrowRight: 7,
};

/**
 * 完成率热力图（v0.3 M50）：周报页最上面，过去 26 周，一列一周、一行一个星期几，和周报的一周对齐。
 * 点一格在下面写那天的完成数，周报翻到那一周。键盘：整张图只有一格能 Tab 进来，方向键在格子间走。
 */
export function Heatmap({
  today,
  reportDay,
  first,
  shownEnd,
  onPick,
  themed = false,
}: Props) {
  const query = useHeatmapData(today, reportDay);
  const [selected, setSelected] = useState<DateString | null>(null);
  const [focused, setFocused] = useState<DateString | null>(null);
  const grid = useRef<HTMLDivElement>(null);

  const ready = query.data !== undefined && first !== undefined;
  const weeks = heatmap({
    today,
    reportDay,
    done: query.data?.done ?? [],
    events: query.data?.events ?? [],
  });
  // 能点的格子：开始用那天（最早那一列之前开始用的，从最早那一列）到今天；还没取到时一格都不能点
  const { from } = heatmapRange(today, reportDay);
  const earliest =
    !ready || first === null ? null : first > from ? first : from;
  const clickable = (date: DateString) =>
    earliest !== null && date >= earliest && date <= today;
  const tabStop = [focused, selected, today].find(
    (date): date is DateString => date !== null && clickable(date),
  );

  const pick = (date: DateString) => {
    setSelected(date);
    setFocused(date);
    onPick(date);
  };
  const move = (event: KeyboardEvent, date: DateString) => {
    const days = ARROW_DAYS[event.key];
    if (days === undefined) return;
    event.preventDefault();
    const next = addDays(date, days);
    if (!clickable(next)) return;
    setFocused(next);
    grid.current
      ?.querySelector<HTMLButtonElement>(`[data-date="${next}"]`)
      ?.focus();
  };

  // 翻到别的一周时，概览下方不继续显示上次选中的日期。
  const current =
    themed &&
    selected &&
    (selected < addDays(shownEnd, -6) || selected > shownEnd)
      ? null
      : selected;
  const selectedDay =
    current === null
      ? undefined
      : weeks.flatMap((week) => week.days).find((day) => day?.date === current);

  return (
    <section
      className={
        themed
          ? "report-calendar"
          : "bg-card text-card-foreground space-y-3 rounded-xl border p-4"
      }
    >
      <div className="space-y-0.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className={themed ? undefined : "text-sm font-medium"}>
            {copy.weekly.heatmap.title}
            {themed && (
              <Hint
                label={copy.weekly.heatmap.title}
                text={copy.report.heatHint + copy.weekly.heatmap.hint}
              />
            )}
          </h2>
          <Legend />
        </div>
        {!themed && (
          <p className="text-muted-foreground text-xs">
            {copy.weekly.heatmap.hint}
          </p>
        )}
      </div>

      <div
        ref={grid}
        className={cn(
          "grid gap-[3px] transition-opacity",
          themed && "month-heat",
          !ready && "opacity-60",
        )}
        style={{
          gridTemplateColumns: `auto repeat(${HEATMAP_WEEKS}, minmax(0, 1fr))`,
        }}
        aria-busy={!ready}
      >
        <MonthLabels weeks={weeks} />
        <WeekdayLabels week={weeks[0]} />
        {weeks.map((week, column) =>
          week.days.map((day, row) =>
            day === null ? null : (
              <Cell
                key={day.date}
                day={day}
                column={column}
                row={row}
                clickable={clickable(day.date)}
                title={themed ? dayText(day, true) : undefined}
                selected={day.date === current}
                tabbable={day.date === tabStop}
                onPick={pick}
                onMove={move}
                onFocus={setFocused}
              />
            ),
          ),
        )}
        {weeks.map((week, column) =>
          week.end === shownEnd ? (
            <span
              key="shown"
              aria-hidden
              className="bg-primary h-0.5 rounded-full"
              style={{ gridColumn: column + 2, gridRow: 9 }}
            />
          ) : null,
        )}
      </div>

      {query.isError ? (
        <div className="text-muted-foreground flex items-center gap-2 text-sm">
          <p role="status">{copy.weekly.heatmap.loadFailed}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
          >
            {copy.common.retry}
          </Button>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm" aria-live="polite">
          {selectedDay
            ? dayText(selectedDay, true)
            : themed
              ? copy.report.pick
              : copy.weekly.heatmap.pick}
        </p>
      )}
    </section>
  );
}

/** 那天的完成数：“完成 5/7”；withDate 时前面带日期，“11月3日 周二 · 完成 5/7” */
function dayText(day: HeatmapDay, withDate: boolean): string {
  const text =
    day.total === 0
      ? copy.weekly.heatmap.empty
      : copy.weekly.heatmap.done(day.done, day.total);
  return withDate ? `${formatLongDate(day.date)} · ${text}` : text;
}

function Cell({
  title,
  day,
  column,
  row,
  clickable,
  selected,
  tabbable,
  onPick,
  onMove,
  onFocus,
}: {
  day: HeatmapDay;
  title?: string;
  column: number;
  row: number;
  clickable: boolean;
  selected: boolean;
  tabbable: boolean;
  onPick: (date: DateString) => void;
  onMove: (event: KeyboardEvent, from: DateString) => void;
  onFocus: (date: DateString) => void;
}) {
  // 第 1 行是月份，第 1 列是星期几
  const place = { gridColumn: column + 2, gridRow: row + 2 };
  const shape = "aspect-square w-full rounded-[3px]";
  if (!clickable) {
    return (
      <span aria-hidden className={cn(shape, LEVEL_CLASS[0])} style={place} />
    );
  }
  return (
    <button
      type="button"
      data-date={day.date}
      title={title}
      tabIndex={tabbable ? 0 : -1}
      aria-pressed={selected}
      aria-label={copy.weekly.heatmap.cell(
        formatLongDate(day.date),
        dayText(day, false),
      )}
      className={cn(
        shape,
        LEVEL_CLASS[day.level],
        "focus-visible:ring-ring ring-offset-card outline-none focus-visible:ring-2 focus-visible:ring-offset-1",
        selected && "ring-foreground ring-2 ring-offset-1",
      )}
      style={place}
      onClick={() => onPick(day.date)}
      onKeyDown={(event) => onMove(event, day.date)}
      onFocus={() => onFocus(day.date)}
    />
  );
}

/**
 * 列上面的月份：写在包含那个月 1 号的那一列上（字比一列宽，往右伸出去）。
 * 第一列总写它的月份，除非两列以内就有下一个月的名字，挤在一起就不写。
 */
function MonthLabels({ weeks }: { weeks: readonly HeatmapWeek[] }) {
  const labels: { column: number; month: number }[] = [];
  weeks.forEach((week, column) => {
    const start = addDays(week.end, -6);
    for (let offset = 0; offset < 7; offset++) {
      const date = addDays(start, offset);
      if (date.endsWith("-01")) {
        labels.push({ column, month: Number(date.slice(5, 7)) });
        return;
      }
    }
  });
  const firstWeek = weeks[0];
  if (firstWeek && (labels[0]?.column ?? Infinity) > 2) {
    labels.unshift({
      column: 0,
      month: Number(addDays(firstWeek.end, -6).slice(5, 7)),
    });
  }
  return labels.map(({ column, month }) => (
    <span
      key={column}
      aria-hidden
      className="text-muted-foreground text-[10px] leading-none whitespace-nowrap"
      style={{ gridColumn: column + 2, gridRow: 1 }}
    >
      {copy.weekly.heatmap.month(month)}
    </span>
  ));
}

/** 最左边一列：隔一行写一个星期几（“一”“三”“五”“日”），行的先后跟着周报日走 */
function WeekdayLabels({ week }: { week: HeatmapWeek | undefined }) {
  if (!week) return null;
  const start = addDays(week.end, -6);
  return [0, 2, 4, 6].map((row) => {
    const name = copy.dates.weekdays[weekday(addDays(start, row))] ?? "";
    return (
      <span
        key={row}
        aria-hidden
        className="text-muted-foreground self-center pr-1 text-[10px] leading-none"
        style={{ gridColumn: 1, gridRow: row + 2 }}
      >
        {name.slice(-1)}
      </span>
    );
  });
}

/** 右上角的图例：0% 到 100% 四档 */
function Legend() {
  const levels: HeatLevel[] = [1, 2, 3, 4];
  return (
    <div
      aria-hidden
      className="text-muted-foreground flex shrink-0 items-center gap-1 text-[10px]"
    >
      {copy.weekly.heatmap.less}
      {levels.map((level) => (
        <span
          key={level}
          className={cn("size-2.5 rounded-[2px]", LEVEL_CLASS[level])}
        />
      ))}
      {copy.weekly.heatmap.more}
    </div>
  );
}
