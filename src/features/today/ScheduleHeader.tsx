import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { DatePicker } from "@/components/date-picker";
import { PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import { usePoolItems } from "@/data/queries";
import { addDays, type DateString } from "@/domain/dates";
import { reviewRemaining } from "@/domain/review";
import { countOnDay } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import { formatLongDate } from "@/lib/format";

/** 今天列表顶部能往前翻（v0.4 2.2）：看的是哪天、最早能翻到哪天、换一天 */
export interface DayNav {
  date: DateString;
  /** 最早一条操作记录那天；还没取到、一条都没有时是今天（翻不了） */
  first: DateString;
  onChange: (date: DateString) => void;
}

interface Props {
  /** 宽屏上和标题排成一行的视图切换 */
  nav?: ReactNode;
  settings: Settings;
  today: DateString;
  /** 日程里的任务；还没取到时不显示收尾入口 */
  items: readonly Item[] | undefined;
  onStartReview: () => void;
  /** 只有今天列表给：日期两边有箭头、点日期选一天。周视图、组合视图不给，只写今天的日期 */
  day?: DayNav;
}

/**
 * 日程相关页面的标题：今天的日期、今天已排几条，右边是收尾的入口，
 * 写着还剩几条（今天没处理的任务，加上事项池里放太久的）。离线时不能点。
 * 今天列表（v0.4 2.2）的日期能往前翻、点开日历选一天；翻到过去的日子时，下面写“只能看”，
 * 收尾的入口换成“回到今天”。
 */
export function ScheduleHeader({
  nav,
  settings,
  today,
  items,
  onStartReview,
  day,
}: Props) {
  const pooled = usePoolItems().data ?? [];
  // 离线时不能收尾（v0.2）：收尾全是修改
  const offline = useOffline();
  const past = day !== undefined && day.date < today;
  return (
    <PageHeader
      nav={nav}
      title={
        day ? <DaySwitch day={day} today={today} /> : formatLongDate(today)
      }
      subtitle={
        past
          ? copy.pastDay.readOnly
          : copy.today.quota(
              countOnDay(items ?? [], today),
              settings.daily_limit,
            )
      }
      actions={
        past ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => day.onChange(today)}
          >
            {copy.pastDay.backToToday}
          </Button>
        ) : (
          items && (
            <Button
              variant="outline"
              size="sm"
              disabled={offline}
              onClick={onStartReview}
            >
              {copy.today.startReview(
                reviewRemaining(items, pooled, today, settings),
              )}
            </Button>
          )
        )
      }
    />
  );
}

/** “‹ 12月2日 周三 ›”：箭头一天一天翻，点日期打开日历；最早到第一条操作记录那天，最晚到今天。 */
function DaySwitch({ day, today }: { day: DayNav; today: DateString }) {
  const { date, first, onChange } = day;
  return (
    <span className="-ml-2 flex items-center">
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground size-8"
        aria-label={copy.pastDay.previous}
        title={copy.pastDay.previous}
        disabled={date <= first}
        onClick={() => onChange(addDays(date, -1))}
      >
        <ChevronLeft />
      </Button>
      <DatePicker
        value={date}
        onChange={onChange}
        today={today}
        min={first}
        max={today}
        icon={false}
        aria-label={copy.pastDay.pick}
        // 当标题用：和原来的标题一样大，没有边框
        className="hover:bg-accent h-auto rounded-md border-0 bg-transparent px-1 text-2xl font-semibold tracking-tight shadow-none dark:bg-transparent"
      />
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground size-8"
        aria-label={copy.pastDay.next}
        title={copy.pastDay.next}
        disabled={date >= today}
        onClick={() => onChange(addDays(date, 1))}
      >
        <ChevronRight />
      </Button>
    </span>
  );
}
