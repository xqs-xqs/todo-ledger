// 统一的日期选择（v0.4 1.5）：一个按钮，点开是日历。新建、截止日期、挪日期、拆分、安排到某一天、
// 周期事项的日期都用它，手机和电脑一样。不用系统自带的日期框：空着时的占位字跟着系统语言走，
// 在 Windows 上会显示成“yyyy/mm/日”。
// 日历自己画（一个月一张表，按周排在 src/lib/calendar.ts），不用 react-day-picker：它连着 date-fns，
// 打包后多 23 KB（gzip），这里只要选一天。弹出的位置、点外面关掉、在对话框里叠着用交给 Radix 的 Popover。
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type RefObject } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { copy } from "@/copy";
import { addDays, type DateString } from "@/domain/dates";
import {
  addMonths,
  monthOf,
  monthWeeks,
  sameDayIn,
  type MonthString,
} from "@/lib/calendar";
import { formatLongDate, formatPickedDate } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Props {
  /** 空的是还没选（截止日期是“不设”） */
  value: DateString;
  onChange: (value: DateString) => void;
  /** 逻辑上的今天（按日界线算）：日历里标出今天、按钮上的字和今天不是同一年时带年份 */
  today: DateString;
  /** 能选的最早一天，之前的灰掉、点不了；不给就不限 */
  min?: DateString;
  /** 能选的最晚一天（v0.4 2.2，查看过去某天到今天为止），之后的灰掉；不给就不限 */
  max?: DateString;
  /** 按钮前面的日历图标：今天列表顶部的日期（v0.4 2.2）当标题用，不要图标 */
  icon?: boolean;
  /** 空着时按钮上的字，比如“不设截止” */
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  /** 日程标题另有排版；不传时用完整日期。 */
  labelText?: string;
  collisionPadding?: number;
  "aria-label"?: string;
  className?: string;
}

export function DatePicker({
  value,
  onChange,
  today,
  min,
  max,
  icon = true,
  placeholder = copy.datePicker.empty,
  disabled = false,
  id,
  labelText,
  collisionPadding,
  "aria-label": ariaLabel,
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const label = value === "" ? placeholder : formatPickedDate(value, today);
  const grid = useRef<HTMLDivElement>(null);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        disabled={disabled}
        aria-label={ariaLabel && `${ariaLabel}：${label}`}
        className={cn(
          "border-input dark:bg-input/30 flex h-9 shrink-0 items-center gap-1.5 rounded-md border bg-transparent px-3 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none",
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
          value === "" && "text-muted-foreground",
          className,
        )}
      >
        {icon && <CalendarDays className="text-muted-foreground size-4" />}
        {labelText ?? label}
      </PopoverTrigger>
      <PopoverContent
        collisionPadding={collisionPadding}
        className="w-auto p-2"
        align="start"
        // 打开时焦点落在选中的那天（没选的是今天），不是左上角的“上个月”
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          grid.current
            ?.querySelector<HTMLButtonElement>("button[tabindex='0']")
            ?.focus();
        }}
      >
        <Calendar
          gridRef={grid}
          value={value}
          today={today}
          min={min}
          max={max}
          onPick={(date) => {
            onChange(date);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** 方向键挪几天：左右一天，上下一周 */
const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

const NAV_BUTTON =
  "hover:bg-accent focus-visible:ring-ring/50 inline-flex size-8 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-30";

/**
 * 一个月的日历：上面翻月，下面一周一行、星期一在最左边。能选的最早一天之前、最晚一天之后的灰掉，
 * 那一月之前、之后也翻不过去。键盘：方向键挪一天或一周（跨月自动翻过去），PageUp / PageDown 翻月，Enter 选中。
 * 只有一天能用 Tab 进来（选中的那天，没选的是今天），其余靠方向键，和一张表格的用法一样。
 */
export function Calendar({
  gridRef,
  dayHints,
  value,
  today,
  min,
  max,
  onPick,
}: {
  gridRef: RefObject<HTMLDivElement | null>;
  /** 常驻月历可标出有日程的日期，弹出的日期选择器不传。 */
  dayHints?: ReadonlyMap<DateString, string>;
  value: DateString;
  today: DateString;
  min?: DateString;
  max?: DateString;
  onPick: (date: DateString) => void;
}) {
  const allowed = (date: DateString) =>
    (min === undefined || date >= min) && (max === undefined || date <= max);
  /** 超出范围的换成最近的那一头 */
  const clamp = (date: DateString) =>
    min !== undefined && date < min
      ? min
      : max !== undefined && date > max
        ? max
        : date;
  // 键盘停在哪天；翻月时跟着翻
  const [focused, setFocused] = useState<DateString>(
    clamp(value === "" ? today : value),
  );
  const [month, setMonth] = useState<MonthString>(monthOf(focused));
  const earliestMonth = min === undefined ? undefined : monthOf(min);
  const latestMonth = max === undefined ? undefined : monthOf(max);

  function moveFocus(date: DateString) {
    if (!allowed(date)) return;
    setFocused(date);
    setMonth(monthOf(date));
    // 换了月要等这一月画出来才找得到那一天的按钮
    requestAnimationFrame(() =>
      gridRef.current
        ?.querySelector<HTMLButtonElement>(`button[data-date='${date}']`)
        ?.focus(),
    );
  }

  function turn(months: number) {
    const next = addMonths(month, months);
    setMonth(next);
    // 焦点那天跟着到新的一月里同一个号，超出范围的用最近的那一头
    setFocused(clamp(sameDayIn(focused, next)));
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = KEY_STEPS[event.key];
    if (step !== undefined) {
      event.preventDefault();
      moveFocus(addDays(focused, step));
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      const months = event.key === "PageUp" ? -1 : 1;
      moveFocus(sameDayIn(focused, addMonths(monthOf(focused), months)));
    }
  }

  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const canGoBack = earliestMonth === undefined || month > earliestMonth;
  const canGoForward = latestMonth === undefined || month < latestMonth;

  return (
    <div className="w-[17.5rem] space-y-1">
      <div className="flex items-center justify-between">
        <button
          type="button"
          className={NAV_BUTTON}
          aria-label={copy.datePicker.previousMonth}
          disabled={!canGoBack}
          onClick={() => turn(-1)}
        >
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-sm font-medium" aria-live="polite">
          {copy.datePicker.month(year, monthNumber)}
        </p>
        <button
          type="button"
          className={NAV_BUTTON}
          aria-label={copy.datePicker.nextMonth}
          disabled={!canGoForward}
          onClick={() => turn(1)}
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div ref={gridRef} role="grid" onKeyDown={onKeyDown}>
        <div role="row" className="grid grid-cols-7">
          {copy.datePicker.weekdays.map((name) => (
            <span
              key={name}
              role="columnheader"
              className="text-muted-foreground py-1 text-center text-xs"
            >
              {name}
            </span>
          ))}
        </div>
        {monthWeeks(month).map((week, row) => (
          <div key={row} role="row" className="grid grid-cols-7">
            {week.map((date, column) =>
              date === null ? (
                <span key={column} role="gridcell" />
              ) : (
                <span key={date} role="gridcell" className="p-0.5">
                  <button
                    type="button"
                    data-date={date}
                    tabIndex={date === focused ? 0 : -1}
                    disabled={!allowed(date)}
                    aria-pressed={date === value}
                    aria-current={date === today ? "date" : undefined}
                    data-planned={dayHints?.has(date) || undefined}
                    title={dayHints?.get(date)}
                    aria-label={
                      dayHints?.has(date)
                        ? formatLongDate(date) +
                          copy.task.separator +
                          dayHints.get(date)
                        : formatLongDate(date)
                    }
                    onClick={() => onPick(date)}
                    onFocus={() => setFocused(date)}
                    className={cn(
                      "flex h-9 w-full items-center justify-center rounded-md text-sm outline-none",
                      "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                      "disabled:text-muted-foreground/40 disabled:cursor-not-allowed",
                      date === value
                        ? "bg-primary text-primary-foreground"
                        : "hover:bg-accent disabled:hover:bg-transparent",
                      date === today &&
                        date !== value &&
                        "text-primary font-semibold",
                    )}
                  >
                    {Number(date.slice(8))}
                  </button>
                </span>
              ),
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
