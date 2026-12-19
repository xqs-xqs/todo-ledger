import { Page, PageHeader, StatusMessage } from "@/components/page";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { usePoolItems } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { expiredQueue } from "@/domain/expiry";
import { reviewQueue, reviewRemaining } from "@/domain/review";
import type { Item, Settings } from "@/domain/types";
import { isReportDay } from "@/domain/weekly";
import { NewTaskForm } from "@/features/today/NewTaskForm";
import { WeeklyReport } from "@/features/weekly/WeeklyReport";
import { useRestoredState } from "@/hooks/useRestoredState";
import { useRestoredWindowScroll } from "@/hooks/useRestoredScroll";
import { isDayOrNull } from "@/lib/devicePrefs";

import { ExpiredStep } from "./ExpiredStep";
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
 * 晚上的收尾把第 1 步（今天没处理的任务）和第 2 步（事项池里放太久的）列在同一页，上下两组，
 * “还剩 N 条”是两组加起来，和今天页入口上的“剩 N”是同一个数（reviewRemaining）。
 * 原来要先清空第 1 步才显示第 2 步：在第 2 步把一条排进今天，它成了第 1 步的任务，页面跳回第 1 步，
 * 只剩这一条，放太久的整组看不见了。现在它只是从下面一组挪到上面一组。
 * 两组都处理完：周报那天（“周报在星期几”）接着第 3 步看周报，点“下一步”才往下走（记在本机，关掉再打开不再出现）；
 * 再接着第 4 步计划明天，可以跳过。哪一步看数据：两组都空了才往下走。
 * 补做只有第 1 步：处理完自动回到今天，要排什么在今天页加，过期的留到晚上的收尾。
 */
export function ReviewPage({ mode, settings, today, items, onExit }: Props) {
  const queue = reviewQueue(items, today);
  useRestoredWindowScroll(`review:${mode}`, true);
  const makeup = mode === "makeup";
  const evening = !makeup && onExit !== undefined;
  const pooled = usePoolItems();
  // 第 3 步看过了没有：记的是哪天看的，第二天自然又是没看过
  const [weeklySeen, setWeeklySeen] = useRestoredState<DateString | null>(
    "review-weekly-seen",
    null,
    isDayOrNull,
  );
  const weeklyDue =
    evening &&
    isReportDay(today, settings.weekly_report_day) &&
    weeklySeen !== today;
  const expired = evening
    ? expiredQueue(pooled.data ?? [], today, settings)
    : [];
  const poolMissing = evening && pooled.data === undefined;
  const step =
    queue.length > 0 || expired.length > 0
      ? "process"
      : !evening
        ? "finished"
        : poolMissing
          ? pooled.isError
            ? "poolError"
            : "loading"
          : weeklyDue
            ? "weekly"
            : "plan";
  // 晚上的收尾和入口数同一份：今天没处理的加上放太久的
  const remaining = evening
    ? reviewRemaining(items, pooled.data ?? [], today, settings)
    : queue.length;
  const exit = onExit && (
    <Button variant="ghost" size="sm" onClick={onExit}>
      {copy.review.back}
    </Button>
  );

  return (
    <Page>
      <PageHeader
        title={makeup ? copy.review.makeupTitle : copy.review.title}
        subtitle={remaining > 0 ? copy.review.remaining(remaining) : undefined}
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

      {step === "plan" && onExit ? (
        <PlanTomorrow
          settings={settings}
          today={today}
          items={items}
          onFinish={onExit}
        />
      ) : step === "process" ? (
        <>
          {queue.length > 0 && (
            <section className="space-y-3">
              {evening && (
                <h2 className="px-1 text-lg font-semibold">
                  {copy.review.tasksTitle(queue.length)}
                </h2>
              )}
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
            </section>
          )}
          {expired.length > 0 && (
            <ExpiredStep
              queue={expired}
              today={today}
              settings={settings}
              scheduleItems={items}
            />
          )}
          {/* 第 1 步还有任务、池子还没取到：先处理任务，放太久的等取到了再出现在下面 */}
          {poolMissing && pooled.isError && (
            <StatusMessage
              text={copy.review.expired.loadFailed}
              onRetry={() => void pooled.refetch()}
            />
          )}
        </>
      ) : step === "weekly" ? (
        <section className="space-y-3">
          <div className="space-y-0.5 px-1">
            <h2 className="text-lg font-semibold">{copy.weekly.title}</h2>
            <p className="text-muted-foreground text-sm">
              {copy.review.weekly.hint}
            </p>
          </div>
          <WeeklyReport end={today} today={today} />
          <div className="flex justify-end">
            <Button onClick={() => setWeeklySeen(today)}>
              {copy.review.weekly.next}
            </Button>
          </div>
        </section>
      ) : step === "loading" ? (
        <StatusMessage text={copy.common.loading} />
      ) : step === "poolError" ? (
        <StatusMessage
          text={copy.review.expired.loadFailed}
          onRetry={() => void pooled.refetch()}
        />
      ) : (
        <div className="text-muted-foreground flex flex-col items-center gap-3 py-16 text-sm">
          <p role="status">{copy.review.finished}</p>
          {onExit && (
            <Button variant="outline" size="sm" onClick={onExit}>
              {copy.review.back}
            </Button>
          )}
        </div>
      )}
    </Page>
  );
}
