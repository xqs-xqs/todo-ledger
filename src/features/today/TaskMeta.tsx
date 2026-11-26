import { DeadlineText } from "@/components/deadline-text";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import { delayLevel, taskDelayDays } from "@/domain/delay";
import type { Item, Settings } from "@/domain/types";
import { formatTaskMeta } from "@/lib/format";

// 类名要写完整，Tailwind 靠扫描源码里的字面量生成样式
const delayTextClasses = [
  "text-muted-foreground",
  "text-delay-1",
  "text-delay-2",
  "text-delay-3",
] as const;

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
}

/**
 * 卡片上的“原定 11/3 · 已拖 6 天 · 改期 1 次”，按拖延天数变色；已完成的统一用弱化色。
 * 设了截止日期的（v0.3）前面多一段“截止 12/1 · 还有 3 天”，颜色按离截止还有几天，和拖延各管各的。
 */
export function TaskMeta({ item, today, settings }: Props) {
  const delay = taskDelayDays(item, today);
  const level =
    item.state === "done" ? 0 : delayLevel(delay, settings.delay_levels);
  const rest = formatTaskMeta(item, delay, today);
  // 周期事项的那一期还是“还有 3 天到期”的写法，统一成截止日期的写法在 M48
  const deadline = item.recurring === "" && item.due_date !== "";
  return (
    <p className="text-sm">
      {deadline && (
        <DeadlineText item={item} today={today} lead={settings.due_lead_days} />
      )}
      {deadline && rest !== "" && (
        <span className="text-muted-foreground">{copy.task.separator}</span>
      )}
      <span className={delayTextClasses[level]}>{rest}</span>
    </p>
  );
}
