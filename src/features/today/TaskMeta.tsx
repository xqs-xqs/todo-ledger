import { DeadlineText } from "@/components/deadline-text";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import { delayLevel, taskDelayDays } from "@/domain/delay";
import type { Item, Settings } from "@/domain/types";
import { formatTaskMeta } from "@/lib/format";

import { MetaButton } from "./MetaButton";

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
  /** 给了就是个按钮：点了打开操作记录（v0.5 2.3） */
  onOpen?: () => void;
}

/**
 * 卡片上的“原定 11/3 · 已拖 6 天 · 改期 1 次”，按拖延天数变色；已完成的统一用弱化色。
 * 设了截止日期的（v0.3）前面多一段“截止 12/1 · 还有 3 天”，颜色按离截止还有几天，和拖延各管各的。
 * 周期事项的那一期也是这样（M48），原定日期就是截止日期，后面不再写“原定”“已拖”。
 */
export function TaskMeta({ item, today, settings, onOpen }: Props) {
  const delay = taskDelayDays(item, today);
  const level =
    item.state === "done" ? 0 : delayLevel(delay, settings.delay_levels);
  const rest = formatTaskMeta(item, delay, today);
  // 周期事项的那一期（v0.3 M48 起）截止日期就是到期日，和别的截止日期一个写法；
  // 上线前就进了日程的那一期没有截止日期，formatTaskMeta 照旧写“还有 3 天到期”
  const deadline = item.due_date !== "";
  const content = (
    <>
      {deadline && (
        <DeadlineText item={item} today={today} lead={settings.due_lead_days} />
      )}
      {deadline && rest !== "" && (
        <span className="text-muted-foreground">{copy.task.separator}</span>
      )}
      <span className={delayTextClasses[level]}>{rest}</span>
    </>
  );
  if (!onOpen) return <p className="text-sm">{content}</p>;
  return (
    <MetaButton className="text-sm" onOpen={onOpen}>
      {content}
    </MetaButton>
  );
}
