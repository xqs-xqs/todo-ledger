import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { copy } from "@/copy";
import { weeklyReport, type WeekEvent } from "@/domain/weekly";

import { WeeklyOverview } from "./WeeklyOverview";

const today = "2026-12-14";
const end = "2026-12-20";

test("刚开始用没有历史均值，未到的六天不显示为零", () => {
  const report = weeklyReport({
    end,
    firstDate: null,
    items: [],
    events: [],
    tags: [],
  });
  const html = renderToStaticMarkup(
    <WeeklyOverview report={report} today={today} stale={false} />,
  );
  expect(html).toContain(copy.weekly.noBaseline);
  expect(html).toContain(copy.report.emptyCurrent);
  expect(html.match(/data-bar=/g)).toHaveLength(7);
  expect(html.match(/data-future=/g)).toHaveLength(6);
  expect(html).not.toContain("data-detail=");
  expect(html).not.toContain("data-flow=");
});

test("收尾周报按原计划日显示明细，保留多个标签、说明和有历史进出的池子", () => {
  const event: WeekEvent = {
    item: "t1",
    action: "defer",
    logical_date: "2026-12-15",
    from_date: today,
    from_pool: "",
    to_pool: "",
    tags: ["a", "b"],
    note: "等对方回复",
  };
  const report = weeklyReport({
    end,
    firstDate: "2026-12-09",
    items: [
      {
        id: "t1",
        title: "整理采访",
        pool: "unscheduled",
        state: "scheduled",
        original_date: today,
        pooled_at: "",
      },
    ],
    events: [
      {
        ...event,
        item: "t2",
        action: "create",
        logical_date: "2026-12-09",
        from_date: "",
        to_pool: "article",
        tags: [],
        note: "",
      },
      event,
    ],
    tags: [
      { id: "a", name: "时间不够" },
      { id: "b", name: "需要确认" },
    ],
  });
  const html = renderToStaticMarkup(
    <WeeklyOverview report={report} today={end} stale={false} />,
  );
  expect(html).toContain("data-embedded");
  expect(html).toContain(`<button data-bar="${today}"`);
  expect(html).toContain(`id="detail-${today}"`);
  expect(html).toContain("整理采访");
  expect(html).toContain("顺延 · 时间不够、需要确认");
  expect(html).toContain(event.note);
  expect(html.match(/data-reason=/g)).toHaveLength(2);
  expect(html).toContain('data-flow="article"');
  expect(html).toContain(copy.weekly.average(1, "0"));
  expect(html).not.toContain(copy.weekly.noBaseline);
});
