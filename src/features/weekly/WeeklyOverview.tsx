import type { ReactNode } from "react";
import { ArrowUp } from "lucide-react";
import { LinkedText } from "@/components/linked-text";
import { copy } from "@/copy";
import { weekday, type DateString } from "@/domain/dates";
import {
  UNTAGGED,
  type PoolFlow,
  type WeeklyReport as Report,
} from "@/domain/weekly";
import { formatAverage, formatLongDate, formatShortDate } from "@/lib/format";
import { hasFlow, leftoverReason } from "./reportText";
import { Hint } from "./Hint";

const { weekly } = copy;
export interface ReportLayout {
  back?: ReactNode;
  tools?: ReactNode;
  calendar?: ReactNode;
}

interface Props extends ReportLayout {
  report: Report;
  today: DateString;
  stale: boolean;
}

export function WeeklyOverview({
  report,
  today,
  stale,
  back,
  tools,
  calendar,
}: Props) {
  const { baselineWeeks: weeks, start, end } = report;
  const noDelays =
    !report.reasons.length && !report.longest.length && !report.leftoverTotal;
  const current = today >= start && today <= end;
  const dates = weekly.range(
    formatShortDate(start, today),
    formatShortDate(end, today),
  );
  return (
    <article
      className="report"
      data-embedded={!calendar || undefined}
      data-quiet={noDelays || undefined}
      aria-busy={stale}
    >
      <header id="report-heading" className="report-head" tabIndex={-1}>
        {back}
        {tools && <h1>{weekly.title}</h1>}
        <p className="report-dates" aria-live="polite">
          <span>{dates}</span>
          {current && tools && (
            <span className="current-period">{copy.scheduleModes.week}</span>
          )}
        </p>
        {tools}
      </header>
      <div className="report-cover">
        <div className="report-summary">
          <div className="report-metrics">
            <Metric
              label={weekly.summary.completed}
              value={report.completed}
              average={report.averageCompleted}
              weeks={weeks}
              hint={copy.report.completedHint}
            />
            <Metric
              label={weekly.summary.leftovers}
              value={report.leftoverTotal}
              average={report.averageLeftoverTotal}
              weeks={weeks}
              hint={weekly.days.hint}
            />
          </div>
          {!weeks && <p className="no-history">{weekly.noBaseline}</p>}
          <ByDay report={report} today={today} />
        </div>
        {calendar}
      </div>
      <div className="report-readout">
        {!noDelays && (
          <>
            <Reasons report={report} />
            <Longest report={report} />
          </>
        )}
        <Flows
          report={report}
          quiet={noDelays}
          current={current && end !== today}
        />
      </div>
      {report.leftoverTotal > 0 && <DailyDetail report={report} />}
    </article>
  );
}

function Metric({
  label,
  value,
  weeks,
  average,
  hint,
}: {
  label: string;
  value: number;
  weeks: number;
  average: number | null;
  hint: string;
}) {
  return (
    <section className="report-metric">
      <h2>
        {label}
        <Hint label={label} text={hint} />
      </h2>
      <p>
        <strong>{value}</strong>
        {weekly.summary.unit}
      </p>
      {average !== null && (
        <small>{weekly.average(weeks, formatAverage(average))}</small>
      )}
    </section>
  );
}

function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({
    behavior: matchMedia("(prefers-reduced-motion:reduce)").matches
      ? "instant"
      : "smooth",
    block: "start",
  });
}
function ByDay({ report, today }: { report: Report; today: DateString }) {
  const max = Math.max(1, ...report.days.map((d) => d.leftovers.length));
  return (
    <section className="report-days" aria-label={weekly.days.title}>
      <div className="byday-title">
        <h2>{copy.weekly.summary.leftovers}</h2>
        <span>{copy.report.byDay}</span>
      </div>
      <div className="day-bars">
        {report.days.map(({ date, leftovers }) => {
          const future = date > today,
            n = leftovers.length;
          const label =
            formatLongDate(date) +
            "，" +
            (future
              ? copy.report.future
              : n
                ? copy.report.showDay(weekly.days.count(n))
                : weekly.days.none);
          const body = (
            <>
              <span className="daily-plot" aria-hidden>
                <span>{future ? "–" : n}</span>
                <i style={{ height: n ? Math.round((35 * n) / max) : 0 }} />
              </span>
              <time dateTime={date}>
                <span>{copy.dates.weekdays[weekday(date)]}</span>
                <span>
                  {Number(date.slice(5, 7))}/{Number(date.slice(-2))}
                </span>
              </time>
            </>
          );
          return n ? (
            <button
              key={date}
              data-bar={date}
              className="report-bar"
              title={label}
              aria-label={label}
              onClick={() => goTo("detail-" + date)}
            >
              {body}
            </button>
          ) : (
            <div
              key={date}
              data-bar={date}
              className="report-bar"
              role="img"
              data-future={future || undefined}
              title={label}
              aria-label={label}
            >
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Reasons({ report }: { report: Report }) {
  const max = Math.max(1, ...report.reasons.map((r) => r.count));
  return (
    <section className="reason-panel">
      <h2>
        {weekly.reasons.title}
        <Hint label={weekly.reasons.title} text={copy.report.reasonHint} />
      </h2>
      {report.reasons.length === 0 ? (
        <p className="report-empty">{weekly.reasons.none}</p>
      ) : (
        <table className="reason-table">
          <thead>
            <tr>
              <th scope="col">{copy.report.reason}</th>
              <th scope="col">{copy.report.times}</th>
              {report.baselineWeeks > 0 && (
                <th scope="col">{copy.report.history(report.baselineWeeks)}</th>
              )}
            </tr>
          </thead>
          <tbody>
            {report.reasons.map((reason) => (
              <tr key={reason.tag} data-reason={reason.tag}>
                <th scope="row">
                  {reason.tag === UNTAGGED
                    ? weekly.reasons.untagged
                    : reason.name || weekly.noTag}
                  <div className="reason-track" aria-hidden>
                    <i style={{ width: (100 * reason.count) / max + "%" }} />
                  </div>
                </th>
                <td>{weekly.reasons.count(reason.count)}</td>
                {reason.average !== null && (
                  <td className="muted">{formatAverage(reason.average)}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Longest({ report }: { report: Report }) {
  const { longest } = weekly;
  return (
    <section className="delay-panel">
      <h2>
        {longest.title}
        <Hint label={longest.title} text={copy.report.delayHint} />
      </h2>
      {report.longest.length === 0 ? (
        <p className="report-empty">{longest.none}</p>
      ) : (
        <ol>
          {report.longest.map((row, i) => (
            <li data-delayed={row.item} key={row.item}>
              <span className="rank-no" aria-hidden>
                {i + 1}
              </span>
              <div>
                <p>{row.title}</p>
                <small>
                  {longest.days(row.days)} · {longest.states[row.state]}
                </small>
              </div>
              <span className="delay-time">{longest.delay(row.delayDays)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Flows({
  report,
  quiet,
  current,
}: {
  report: Report;
  quiet: boolean;
  current: boolean;
}) {
  const { pools } = weekly;
  const rows = report.pools.filter(hasFlow);
  const weeks = report.baselineWeeks;
  const mid = Math.ceil(rows.length / 2);
  const groups =
    quiet && rows.length > 5 ? [rows.slice(0, mid), rows.slice(mid)] : [rows];
  return (
    <section className="flow-panel">
      <header>
        <h2>
          {pools.title}
          <Hint label={pools.title} text={copy.report.poolHint + pools.hint} />
        </h2>
        {quiet && (
          <p className="quiet-week">
            {current ? copy.report.emptyCurrent : copy.report.emptyWeek}
          </p>
        )}
      </header>
      {!rows.length ? (
        <p className="report-empty">{pools.none}</p>
      ) : (
        <div className="flow-tables">
          {groups.map((flows, i) => (
            <FlowTable key={i} rows={flows} weeks={weeks} />
          ))}
        </div>
      )}
    </section>
  );
}

function FlowTable({ rows, weeks }: { rows: PoolFlow[]; weeks: number }) {
  const { pools } = weekly;
  return (
    <table className="flow-table">
      <thead>
        <tr>
          <th scope="col">{copy.views.pools}</th>
          <th scope="col">{pools.added}</th>
          {weeks > 0 && (
            <th
              scope="col"
              className="muted"
              title={copy.report.averageAdded(weeks)}
            >
              {copy.report.average(weeks)}
            </th>
          )}
          <th scope="col">{pools.digested}</th>
          {weeks > 0 && (
            <th
              scope="col"
              className="muted"
              title={copy.report.averageDigested(weeks)}
            >
              {copy.report.average(weeks)}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((flow) => (
          <tr key={flow.pool} data-flow={flow.pool}>
            <th scope="row">{copy.pools.names[flow.pool]}</th>
            <td>{flow.added}</td>
            {flow.averageAdded !== null && (
              <td className="muted">{formatAverage(flow.averageAdded)}</td>
            )}
            <td>{flow.digested}</td>
            {flow.averageDigested !== null && (
              <td className="muted">{formatAverage(flow.averageDigested)}</td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DailyDetail({ report }: { report: Report }) {
  return (
    <section className="details-wrap">
      <header>
        <h2>{copy.report.missed}</h2>
        <button onClick={() => goTo("report-heading")}>
          {copy.report.top}
          <ArrowUp />
        </button>
      </header>
      <div className="dates-detail">
        {report.days
          .filter((day) => day.leftovers.length > 0)
          .map((day) => (
            <section
              id={"detail-" + day.date}
              key={day.date}
              className="date-detail"
              tabIndex={-1}
            >
              <h3>
                {formatLongDate(day.date)}
                <span>{weekly.days.count(day.leftovers.length)}</span>
              </h3>
              <ul>
                {day.leftovers.map((item) => (
                  <li key={item.item} data-detail={item.item}>
                    <span>{item.title}</span>
                    <div>
                      <span>{leftoverReason(item)}</span>
                      {item.note && (
                        <p>
                          <LinkedText text={item.note} />
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
      </div>
    </section>
  );
}
