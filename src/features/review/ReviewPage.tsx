import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import { reviewQueue } from "@/domain/review";
import type { Item, Settings } from "@/domain/types";
import { NewTaskForm } from "@/features/today/NewTaskForm";

import { ReviewCard } from "./ReviewCard";

interface Props {
  /** makeup：跨过日界线后补做，处理完才显示今天，不能中途离开；evening：今天的收尾 */
  mode: "makeup" | "evening";
  settings: Settings;
  today: DateString;
  items: readonly Item[];
  /** 晚上的收尾随时可以退出；补做没有这个出口 */
  onExit?: () => void;
}

/**
 * 收尾：逐条处理没做完的任务，顶部写“还剩 N 条”。处理过的任务重新拉取后自己从队列里消失。
 * 补做时上面照样能新增任务。计划明天（第 4 步）等事项池做好后补上。
 */
export function ReviewPage({ mode, settings, today, items, onExit }: Props) {
  const queue = reviewQueue(items, today);
  const makeup = mode === "makeup";
  const exit = onExit && (
    <Button variant="ghost" size="sm" onClick={onExit}>
      {copy.review.back}
    </Button>
  );

  return (
    <Page>
      <PageHeader
        title={makeup ? copy.review.makeupTitle : copy.review.title}
        subtitle={
          queue.length > 0 ? copy.review.remaining(queue.length) : undefined
        }
        actions={exit}
      />

      {makeup && (
        <>
          <p className="text-muted-foreground px-1 text-sm">
            {copy.review.makeupHint}
          </p>
          <NewTaskForm today={today} settings={settings} items={items} />
        </>
      )}

      {queue.length === 0 ? (
        <div className="text-muted-foreground flex flex-col items-center gap-3 py-16 text-sm">
          <p role="status">{copy.review.finished}</p>
          {onExit && (
            <Button variant="outline" size="sm" onClick={onExit}>
              {copy.review.back}
            </Button>
          )}
        </div>
      ) : (
        <ul className="space-y-2">
          {queue.map((item) => (
            <ReviewCard
              key={item.id}
              item={item}
              today={today}
              settings={settings}
              items={items}
            />
          ))}
        </ul>
      )}
    </Page>
  );
}
