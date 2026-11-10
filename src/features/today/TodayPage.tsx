import { Page, PageHeader, StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import { useActiveItems } from "@/data/queries";
import { countOnDay } from "@/domain/schedule";
import { todayList, upcomingByDate } from "@/domain/today";
import type { Settings } from "@/domain/types";
import { useLogicalToday } from "@/hooks/useLogicalToday";
import { formatLongDate } from "@/lib/format";

import { NewTaskForm } from "./NewTaskForm";
import { TaskCard } from "./TaskCard";

/**
 * 今天列表：过期没处理的、今天的、今天做完的。
 * 最下面是折叠起来的“以后”，在本周列表（M21）之前，计划在以后的任务从这里看和挪。
 */
export function TodayPage({ settings }: { settings: Settings }) {
  const today = useLogicalToday(settings.day_boundary);
  const query = useActiveItems(today);
  const items = query.data ?? [];
  const { pending, done } = todayList(items, today);
  const upcoming = upcomingByDate(items, today);
  const card = { today, settings, items };

  return (
    <Page>
      <PageHeader
        title={formatLongDate(today)}
        subtitle={copy.today.quota(
          countOnDay(items, today),
          settings.daily_limit,
        )}
      />

      <NewTaskForm {...card} />

      {query.isPending ? (
        <StatusMessage text={copy.common.loading} />
      ) : query.isError && !query.data ? (
        <StatusMessage
          text={copy.today.loadFailed}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          {pending.length === 0 && done.length === 0 && (
            <StatusMessage text={copy.today.empty} />
          )}
          <ul className="space-y-2">
            {pending.map((item) => (
              <TaskCard key={item.id} item={item} {...card} />
            ))}
          </ul>
          {done.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-muted-foreground px-1 text-sm">
                {copy.today.doneHeading}
              </h2>
              <ul className="space-y-2">
                {done.map((item) => (
                  <TaskCard key={item.id} item={item} {...card} />
                ))}
              </ul>
            </section>
          )}
          {upcoming.length > 0 && (
            <details className="space-y-2">
              <summary className="text-muted-foreground cursor-pointer px-1 text-sm">
                {copy.today.upcoming(
                  upcoming.reduce((sum, group) => sum + group.items.length, 0),
                )}
              </summary>
              {upcoming.map((group) => (
                <section key={group.date} className="space-y-2 pt-2">
                  <h3 className="text-muted-foreground flex justify-between px-1 text-xs">
                    <span>{formatLongDate(group.date)}</span>
                    <span>
                      {copy.today.dayQuota(
                        group.items.length,
                        settings.daily_limit,
                      )}
                    </span>
                  </h3>
                  <ul className="space-y-2">
                    {group.items.map((item) => (
                      <TaskCard key={item.id} item={item} {...card} />
                    ))}
                  </ul>
                </section>
              ))}
            </details>
          )}
        </>
      )}
    </Page>
  );
}
