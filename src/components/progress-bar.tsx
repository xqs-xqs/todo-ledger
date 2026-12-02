// 卡片上的进度（v0.4 1.6）：一条细进度条，旁边写“3 / 20”。超过目标照写“21 / 20”，进度条满格。没设目标数的不显示。
import { copy } from "@/copy";
import { progressRatio } from "@/domain/progress";
import type { Item } from "@/domain/types";
import { cn } from "@/lib/utils";

export function ProgressBar({
  item,
  className,
}: {
  item: Pick<Item, "target_count" | "done_count">;
  className?: string;
}) {
  const ratio = progressRatio(item);
  if (ratio === null) return null;
  const text = copy.progress.count(item.done_count, item.target_count);
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div
        role="progressbar"
        aria-label={copy.progress.label}
        aria-valuemin={0}
        aria-valuemax={item.target_count}
        aria-valuenow={Math.min(item.done_count, item.target_count)}
        aria-valuetext={text}
        className="bg-secondary h-1.5 flex-1 overflow-hidden rounded-full"
      >
        <div
          className="bg-primary h-full rounded-full"
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
        {text}
      </span>
    </div>
  );
}
