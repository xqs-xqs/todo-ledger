import type { ReactNode } from "react";

import { LinkedText } from "@/components/linked-text";
import { StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import { useTags, useWeekData } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import {
  UNTAGGED,
  weeklyReport,
  type WeeklyReport as Report,
} from "@/domain/weekly";
import { useRestoredWindowScroll } from "@/hooks/useRestoredScroll";
import { useAppearance } from "@/hooks/useTheme";
import { formatAverage, formatLongDate, formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import { WeeklyOverview, type ReportLayout } from "./WeeklyOverview";
import { hasFlow, leftoverReason } from "./reportText";
import "./report.css";

interface Props extends ReportLayout {
  /** 这一周的最后一天（周报那天） */
  end: DateString;
  today: DateString;
  /** 独立周报页记住滚动位置。收尾里沿用收尾页自己的位置。 */
  scrollKey?: string;
}

/**
 * 一周的周报（v0.2）：每次从操作记录现算（src/domain/weekly.ts）。顶栏的周报页和收尾第 3 步共用。
 * 往前翻时先接着显示上一周的，标题的日期跟着显示的那一周，数据回来再换。
 */
export function WeeklyReport({ end, today, scrollKey, ...layout }: Props) {
  const themed = useAppearance() !== "original";
  const { week, first } = useWeekData(end);
  const { tags } = useTags();
  // 加载提示还没有足够的高度，提前恢复会把位置截到顶部。
  const ready = !!week.data && first.data !== undefined && !!tags.data;
  useRestoredWindowScroll(scrollKey ?? null, ready);
  if (ready) {
    const report = weeklyReport({
      ...week.data,
      tags: tags.data,
      firstDate: first.data,
    });
    if (themed)
      return (
        <WeeklyOverview
          report={report}
          today={today}
          stale={week.isPlaceholderData}
          {...layout}
        />
      );
    return (
      <ReportBody
        report={report}
        today={today}
        stale={week.isPlaceholderData}
      />
    );
  }
  const failed = week.isError || first.isError || tags.isError;
  const message = (
    <StatusMessage
      text={failed ? copy.weekly.loadFailed : copy.common.loading}
      onRetry={
        failed
          ? () => {
              void week.refetch();
              void first.refetch();
              void tags.refetch();
            }
          : undefined
      }
    />
  );
  if (!layout.back) return message;
  return (
    <article className="report">
      <header className="report-head">
        {layout.back}
        <h1>{copy.weekly.title}</h1>
        {layout.tools}
      </header>
      {message}
    </article>
  );
}

/** 这一周是哪几天：“11/16 – 11/22” */
function weekLabel(start: DateString, end: DateString, today: DateString) {
  return copy.weekly.range(
    formatShortDate(start, today),
    formatShortDate(end, today),
  );
}

function ReportBody({
  report,
  today,
  stale,
}: {
  report: Report;
  today: DateString;
  /** 显示的还是上一次的（新的一周还在取） */
  stale: boolean;
}) {
  const { weekly } = copy;
  const average = (value: number | null) =>
    value === null
      ? undefined
      : weekly.average(report.baselineWeeks, formatAverage(value));
  const pools = report.pools.filter(hasFlow);

  return (
    <div
      className={cn("space-y-4 transition-opacity", stale && "opacity-60")}
      aria-busy={stale}
    >
      <p className="text-muted-foreground px-1 text-sm">
        {weekLabel(report.start, report.end, today)}
        {report.baselineWeeks === 0 && ` · ${weekly.noBaseline}`}
      </p>

      <div className="grid grid-cols-2 gap-2">
        <Stat
          label={weekly.summary.leftovers}
          value={report.leftoverTotal}
          average={average(report.averageLeftoverTotal)}
        />
        <Stat
          label={weekly.summary.completed}
          value={report.completed}
          average={average(report.averageCompleted)}
        />
      </div>

      <Card title={weekly.days.title} hint={weekly.days.hint}>
        <ul className="space-y-3">
          {report.days.map((day) => (
            <li key={day.date} className="space-y-1">
              <p className="flex justify-between text-sm font-medium">
                <span>{formatLongDate(day.date)}</span>
                <span className="text-muted-foreground font-normal">
                  {day.leftovers.length > 0
                    ? weekly.days.count(day.leftovers.length)
                    : weekly.days.none}
                </span>
              </p>
              {day.leftovers.length > 0 && (
                <ul className="space-y-0.5">
                  {day.leftovers.map((left) => (
                    <li key={left.item} className="text-sm">
                      <p className="flex justify-between gap-3">
                        <span className="min-w-0 truncate">{left.title}</span>
                        <span className="text-muted-foreground max-w-[65%] truncate text-right">
                          {leftoverReason(left)}
                        </span>
                      </p>
                      {left.note !== "" && (
                        <p className="text-muted-foreground text-xs break-words whitespace-pre-wrap">
                          <LinkedText text={left.note} />
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card title={weekly.reasons.title}>
        {report.reasons.length === 0 ? (
          <Empty text={weekly.reasons.none} />
        ) : (
          <ul className="space-y-1.5">
            {report.reasons.map((reason) => (
              <Line
                key={reason.tag}
                label={
                  reason.tag === UNTAGGED
                    ? weekly.reasons.untagged
                    : reason.name || weekly.noTag
                }
                value={weekly.reasons.count(reason.count)}
                note={average(reason.average)}
              />
            ))}
          </ul>
        )}
      </Card>

      <Card title={weekly.longest.title}>
        {report.longest.length === 0 ? (
          <Empty text={weekly.longest.none} />
        ) : (
          <ul className="space-y-2">
            {report.longest.map((row) => (
              <li key={row.item} className="space-y-0.5">
                <p className="truncate text-sm">{row.title}</p>
                <p className="text-muted-foreground text-xs">
                  {[
                    weekly.longest.delay(row.delayDays),
                    weekly.longest.days(row.days),
                    weekly.longest.states[row.state],
                  ].join(copy.task.separator)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title={weekly.pools.title}
        hint={
          report.baselineWeeks > 0
            ? weekly.pools.hint + weekly.pools.averageNote(report.baselineWeeks)
            : weekly.pools.hint
        }
      >
        {pools.length === 0 ? (
          <Empty text={weekly.pools.none} />
        ) : (
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr>
                <th className="pb-1 text-left font-normal" />
                <th className="pb-1 text-right font-normal">
                  {weekly.pools.added}
                </th>
                <th className="pb-1 text-right font-normal">
                  {weekly.pools.digested}
                </th>
              </tr>
            </thead>
            <tbody>
              {pools.map((flow) => (
                <tr key={flow.pool}>
                  <td className="py-0.5">{copy.pools.names[flow.pool]}</td>
                  <FlowCell value={flow.added} average={flow.averageAdded} />
                  <FlowCell
                    value={flow.digested}
                    average={flow.averageDigested}
                  />
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

function FlowCell({
  value,
  average,
}: {
  value: number;
  average: number | null;
}) {
  return (
    <td className="py-0.5 text-right tabular-nums">
      {value}
      {average !== null && (
        <span className="text-muted-foreground ml-1 text-xs">
          ({formatAverage(average)})
        </span>
      )}
    </td>
  );
}

function Stat({
  label,
  value,
  average,
}: {
  label: string;
  value: number;
  average?: string;
}) {
  return (
    <div className="bg-card text-card-foreground space-y-0.5 rounded-xl border p-3">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">
        {value}
        <span className="text-muted-foreground ml-1 text-sm font-normal">
          {copy.weekly.summary.unit}
        </span>
      </p>
      {average && <p className="text-muted-foreground text-xs">{average}</p>}
    </div>
  );
}

function Card({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="bg-card text-card-foreground space-y-3 rounded-xl border p-4">
      <div className="space-y-0.5">
        <h2 className="text-sm font-medium">{title}</h2>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Line({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <li className="flex items-baseline justify-between gap-3 text-sm">
      <span className="min-w-0 truncate">{label}</span>
      <span className="shrink-0 tabular-nums">
        {value}
        {note && (
          <span className="text-muted-foreground ml-2 text-xs">{note}</span>
        )}
      </span>
    </li>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="text-muted-foreground text-sm">{text}</p>;
}
