import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import { reviewQueue } from "@/domain/review";
import type { Item, Settings } from "@/domain/types";
import { NewTaskForm } from "@/features/today/NewTaskForm";
import { useRestoredWindowScroll } from "@/hooks/useRestoredScroll";

import { PlanTomorrow } from "./PlanTomorrow";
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
 * 补做时上面照样能新增任务。
 * 晚上的收尾处理完（或者本来就没有要处理的）接着第 4 步计划明天，可以跳过；第 2、3 步是 v0.2 的。
 * 补做没有第 4 步：处理完自动回到今天，要排什么在今天页加。
 */
export function ReviewPage({ mode, settings, today, items, onExit }: Props) {
  const queue = reviewQueue(items, today);
  useRestoredWindowScroll(`review:${mode}`, true);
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

      {queue.length === 0 && !makeup && onExit ? (
        <PlanTomorrow
          settings={settings}
          today={today}
          items={items}
          onFinish={onExit}
        />
      ) : queue.length === 0 ? (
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
