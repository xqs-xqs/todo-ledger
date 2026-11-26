import type { DateString } from "@/domain/dates";
import { deadlineOf, type DeadlineLevel } from "@/domain/due";
import type { Item } from "@/domain/types";
import { formatDeadline } from "@/lib/format";
import { cn } from "@/lib/utils";

// 类名要写完整，Tailwind 靠扫描源码里的字面量生成样式。进了提前几天用橙，过了截止再重一档用红；
// 和拖延变色用同一组颜色，但各算各的（PRD“截止日期”）
const levelClasses: Record<DeadlineLevel, string> = {
  normal: "text-muted-foreground",
  near: "text-delay-2",
  overdue: "text-delay-3",
};

interface Props {
  item: Pick<Item, "due_date" | "state" | "done_date">;
  today: DateString;
  /** 提前几天（设置 due_lead_days） */
  lead: number;
  className?: string;
}

/**
 * 卡片上截止日期那一段：“截止 12/1 · 还有 3 天”，按离截止还有几天变色；没设的什么都不画。
 * 做完的统一用弱化色，只写“截止 12/1”。日程卡片和池子卡片都放在那一行的最前面。
 */
export function DeadlineText({ item, today, lead, className }: Props) {
  const deadline = deadlineOf(item, today, lead);
  if (!deadline) return null;
  const done = item.state !== "scheduled" && item.state !== "pooled";
  return (
    <span
      className={cn(
        done ? "text-muted-foreground" : levelClasses[deadline.level],
        className,
      )}
    >
      {formatDeadline(deadline, today, done)}
    </span>
  );
}
