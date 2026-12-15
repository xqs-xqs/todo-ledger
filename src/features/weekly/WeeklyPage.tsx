import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";

import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { useFirstEventDate } from "@/data/queries";
import { addDays, type DateString } from "@/domain/dates";
import type { Settings } from "@/domain/types";
import { firstWeekEnd, weekEndOf } from "@/domain/weekly";
import { useRestoredState } from "@/hooks/useRestoredState";
import { useAppearance } from "@/hooks/useTheme";
import { isDayOrNull } from "@/lib/devicePrefs";

import { Heatmap } from "./Heatmap";
import { WeeklyReport } from "./WeeklyReport";

interface Props {
  settings: Settings;
  today: DateString;
  onBack: () => void;
}

/**
 * 周报的固定入口（顶栏）：一整页，打开是本周，能往前翻到开始用的第一周。
 * 停在哪一周记在本机，关掉再打开还在那一周；没记过（null）就是本周，跨过一周自然跟着走。
 * 点完成率热力图的一格翻到那一周。收尾第 3 步只有周报，没有热力图。
 */
export function WeeklyPage({ settings, today, onBack }: Props) {
  const [saved, setSaved] = useRestoredState<DateString | null>(
    "weekly-end",
    null,
    isDayOrNull,
  );
  const themed = useAppearance() !== "original";
  const reportDay = settings.weekly_report_day;
  const thisWeek = weekEndOf(today, reportDay);
  // 改过“周报在星期几”时，记着的那天不一定是周报日，换成它所在那一周
  const wanted = saved === null ? thisWeek : weekEndOf(saved, reportDay);
  const first = useFirstEventDate().data;
  const earliest =
    first === undefined ? null : firstWeekEnd(first, thisWeek, reportDay);
  const end =
    wanted > thisWeek
      ? thisWeek
      : earliest !== null && wanted < earliest
        ? earliest
        : wanted;
  const go = (next: DateString) => setSaved(next >= thisWeek ? null : next);

  const { weekly } = copy;
  const calendar = (
    <Heatmap
      themed={themed}
      today={today}
      reportDay={reportDay}
      first={first}
      shownEnd={end}
      onPick={(date) => go(weekEndOf(date, reportDay))}
    />
  );
  if (themed) {
    const nav = (
      <nav className="week-turns" aria-label={copy.report.browse}>
        {end < thisWeek && (
          <button className="report-now" onClick={() => go(thisWeek)}>
            {weekly.thisWeek}
          </button>
        )}
        <button
          aria-label={weekly.previous}
          title={weekly.previous}
          disabled={earliest === null || end <= earliest}
          onClick={() => go(addDays(end, -7))}
        >
          <ChevronLeft />
          <span>{weekly.previous}</span>
        </button>
        <button
          aria-label={weekly.next}
          title={weekly.next}
          disabled={end >= thisWeek}
          onClick={() => go(addDays(end, 7))}
        >
          <span>{weekly.next}</span>
          <ChevronRight />
        </button>
      </nav>
    );
    return (
      <main className="weekly-page">
        <WeeklyReport
          end={end}
          today={today}
          scrollKey="weekly:overview"
          tools={nav}
          calendar={calendar}
          back={
            <button
              onClick={onBack}
              className="q-icon report-back"
              aria-label={weekly.back}
              title={weekly.back}
            >
              <ArrowLeft />
            </button>
          }
        />
      </main>
    );
  }
  return (
    <Page>
      <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
        <ChevronLeft />
        {copy.weekly.back}
      </Button>
      <PageHeader title={copy.weekly.title} />
      {calendar}
      <nav className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={earliest === null || end <= earliest}
          onClick={() => go(addDays(end, -7))}
        >
          <ChevronLeft />
          {copy.weekly.previous}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={end >= thisWeek}
          onClick={() => go(addDays(end, 7))}
        >
          {copy.weekly.next}
          <ChevronRight />
        </Button>
        {end < thisWeek && (
          <Button variant="ghost" size="sm" onClick={() => go(thisWeek)}>
            {copy.weekly.thisWeek}
          </Button>
        )}
      </nav>
      <WeeklyReport end={end} today={today} scrollKey="weekly" />
    </Page>
  );
}
