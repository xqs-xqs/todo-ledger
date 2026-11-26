import { StatusMessage } from "@/components/page";
import { SourceIcon } from "@/components/source-icon";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { usePoolItems } from "@/data/queries";
import { addDays, type DateString } from "@/domain/dates";
import { poolList } from "@/domain/pools";
import { countOnDay, isDayFull, scheduleItem } from "@/domain/schedule";
import { upcomingByDate } from "@/domain/today";
import { isPool, type Item, type Pool, type Settings } from "@/domain/types";
import { PoolTabs } from "@/features/pools/PoolTabs";
import { useRestoredState } from "@/hooks/useRestoredState";
import { useSubmit } from "@/hooks/useSubmit";

interface Props {
  settings: Settings;
  today: DateString;
  /** 日程里的任务，数明天的名额、列出明天已经排了什么 */
  items: readonly Item[];
  onFinish: () => void;
}

/**
 * 收尾第 4 步：计划明天。上面是明天已经排了的，下面按池子列出池子里的条目，
 * 点“放进明天”就排进去（和“安排到”一样，原定日期就是明天）。明天满了就不能再放。可以直接跳过。
 */
export function PlanTomorrow({ settings, today, items, onFinish }: Props) {
  const pooled = usePoolItems();
  const [pool, setPool] = useRestoredState<Pool>(
    "plan-pool",
    "unscheduled",
    isPool,
  );
  const { run, busy } = useSubmit();
  const tomorrow = addDays(today, 1);
  const limit = settings.daily_limit;
  const full = isDayFull(items, tomorrow, limit);
  const planned =
    upcomingByDate(items, today).find((group) => group.date === tomorrow)
      ?.items ?? [];
  const list = poolList(pooled.data ?? [], pool);

  async function plan(item: Item) {
    const result = scheduleItem(
      item,
      { date: tomorrow },
      { now: new Date(), settings, items },
    );
    await run(result, { retry: () => void plan(item) });
  }

  return (
    <section className="space-y-3">
      <div className="space-y-0.5 px-1">
        <h2 className="text-lg font-semibold">{copy.review.plan.title}</h2>
        <p className="text-muted-foreground text-sm">{copy.review.plan.hint}</p>
      </div>

      <div className="bg-card space-y-1 rounded-xl border p-3">
        <p className="text-sm font-medium">
          {copy.review.plan.tomorrow(countOnDay(items, tomorrow), limit)}
        </p>
        {planned.length > 0 && (
          <ul className="text-muted-foreground space-y-0.5 text-sm">
            {planned.map((item) => (
              <li key={item.id} className="truncate">
                <SourceIcon item={item} />
                {item.title}
              </li>
            ))}
          </ul>
        )}
      </div>

      <PoolTabs
        pool={pool}
        // 这里没有周期事项的标签，选到的都是池子
        onChange={(tab) => isPool(tab) && setPool(tab)}
        items={pooled.data ?? []}
      />

      {pooled.isPending ? (
        <StatusMessage text={copy.common.loading} />
      ) : pooled.isError && !pooled.data ? (
        <StatusMessage
          text={copy.pools.loadFailed}
          onRetry={() => void pooled.refetch()}
        />
      ) : list.length === 0 ? (
        <StatusMessage text={copy.review.plan.empty} />
      ) : (
        <ul className="space-y-2">
          {list.map((item) => (
            <li
              key={item.id}
              className="bg-card text-card-foreground flex items-center gap-3 rounded-xl border p-3"
            >
              <span className="line-clamp-2 min-w-0 flex-1 break-words">
                <SourceIcon item={item} />
                {item.title}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || full}
                onClick={() => void plan(item)}
              >
                {full ? copy.review.plan.full : copy.review.plan.add}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Button className="w-full" onClick={onFinish}>
        {copy.review.plan.finish}
      </Button>
    </section>
  );
}
