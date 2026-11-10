import type { DateString } from "@/domain/dates";
import { delayLevel, taskDelayDays } from "@/domain/delay";
import type { Item, Settings } from "@/domain/types";
import { formatTaskMeta } from "@/lib/format";
import { cn } from "@/lib/utils";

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

/** 卡片上的“原定 11/3 · 已拖 6 天 · 改期 1 次”，按拖延天数变色；已完成的统一用弱化色。 */
export function TaskMeta({ item, today, settings }: Props) {
  const delay = taskDelayDays(item, today);
  const level =
    item.state === "done" ? 0 : delayLevel(delay, settings.delay_levels);
  return (
    <p className={cn("text-sm", delayTextClasses[level])}>
      {formatTaskMeta(item, delay, today)}
    </p>
  );
}
