import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { copy } from "@/copy";
import { poolItemsQuery } from "@/data/queries";
import type { Item, Settings } from "@/domain/types";

import { ReviewPage } from "./ReviewPage";

// 今天是 2026-12-19（周六，不是周报日）
const TODAY = "2026-12-19";

const SETTINGS: Settings = {
  day_boundary: "04:00",
  review_reminder_time: "22:30",
  daily_limit: 8,
  defer_threshold: 3,
  defer_basis: "delay_days",
  delay_levels: [1, 3, 7],
  pool_full_list_size: 5,
  due_lead_days: 3,
  pool_limits: {
    idea: 50,
    unscheduled: 20,
    question: 30,
    ponder: 15,
    ask_ai: 20,
    answer: 15,
    video: 20,
    article: 20,
    want: 10,
    buy: 15,
  },
  pool_expiry_days: {
    idea: 30,
    unscheduled: 14,
    question: 14,
    ponder: 30,
    ask_ai: 14,
    answer: 14,
    video: 14,
    article: 14,
    want: 30,
    buy: 30,
  },
  renew_limit: null,
  recurring_remind_days: [3, 1],
  recurring_email_enabled: true,
  recurring_email_to: "",
  recurring_email_time: "09:00",
  weekly_report_day: 0,
};

const item = (overrides: Partial<Item>): Item => ({
  id: "item1",
  pool: "article",
  state: "pooled",
  title: "",
  note: "",
  url: "",
  platform: "",
  pooled_at: "2026-12-01 04:00:00.000Z",
  renew_count: 0,
  renewed_date: "",
  planned_date: "",
  original_date: "",
  due_date: "",
  done_date: "",
  target_count: 0,
  done_count: 0,
  reschedule_count: 0,
  return_count: 0,
  defer_streak: 0,
  rank: 0,
  parent: "",
  recurring: "",
  version: 1,
  ...overrides,
});

/** 晚上的收尾，池子的条目已经取到 */
function renderEvening(items: Item[], pooled: Item[] | undefined) {
  const client = new QueryClient();
  if (pooled) client.setQueryData(poolItemsQuery().queryKey, pooled);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <ReviewPage
        mode="evening"
        settings={SETTINGS}
        today={TODAY}
        items={items}
        onExit={() => {}}
      />
    </QueryClientProvider>,
  );
}

test("从放太久的里排进今天一条后：今天没处理的和放太久的同页列出，“还剩”是两组加起来", () => {
  const scheduledToday = item({
    id: "token",
    title: "Token 成本控制",
    state: "scheduled",
    planned_date: TODAY,
    original_date: TODAY,
  });
  const stale = [
    item({ id: "a", title: "放弃70W算法风口" }),
    item({
      id: "b",
      title: "AI 预训练",
      pooled_at: "2026-11-30 04:00:00.000Z",
    }),
  ];
  const html = renderEvening([scheduledToday], stale);

  expect(html).toContain(copy.review.remaining(3));
  expect(html).toContain(copy.review.tasksTitle(1));
  expect(html).toContain(copy.review.expired.title(2));
  for (const title of ["Token 成本控制", "放弃70W算法风口", "AI 预训练"]) {
    expect(html).toContain(title);
  }
  // 今天没处理的在上面
  expect(html.indexOf("Token 成本控制")).toBeLessThan(
    html.indexOf("放弃70W算法风口"),
  );
});

test("只有放太久的：直接列出，“还剩”数的是它们", () => {
  const html = renderEvening([], [item({ id: "a", title: "放弃70W算法风口" })]);
  expect(html).toContain(copy.review.remaining(1));
  expect(html).toContain(copy.review.expired.title(1));
  expect(html).not.toContain(copy.review.tasksTitle(0));
});

test("池子还没取到：先列出今天没处理的，“还剩”先只数任务", () => {
  const html = renderEvening(
    [
      item({
        id: "t",
        title: "写周报",
        state: "scheduled",
        planned_date: TODAY,
        original_date: TODAY,
      }),
    ],
    undefined,
  );
  expect(html).toContain("写周报");
  expect(html).toContain(copy.review.remaining(1));
});

test("两组都处理完了才到计划明天", () => {
  const html = renderEvening([], []);
  expect(html).toContain(copy.review.plan.title);
  expect(html).not.toContain(copy.review.remaining(0));
});
