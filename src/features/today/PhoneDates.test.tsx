import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { copy } from "@/copy";
import { PhoneDates } from "./PhoneDates";

const props = {
  today: "2026-12-29",
  items: [
    { state: "scheduled", planned_date: "2026-12-30" },
    { state: "done", planned_date: "2026-12-31" },
  ],
  busy: false,
  limit: 1,
  onPick: () => {},
} as const;

test("手机安排时能点未满的日期，不能点已满或晚于本期到期日的日期", () => {
  const html = renderToStaticMarkup(<PhoneDates {...props} max="2026-12-31" />);
  const buttons = html.match(/<button .*?<\/button>/g) ?? [];
  expect(buttons).toHaveLength(7);
  expect(buttons[0]).toContain(copy.schedule.today);
  expect(buttons[0]).not.toContain("disabled");
  expect(buttons[1]).toContain("disabled");
  expect(buttons[1]).toContain(copy.schedule.dayFull);
  expect(buttons[2]).not.toContain("disabled");
  for (const button of buttons.slice(3)) {
    expect(button).toContain("disabled");
    expect(button).toContain(copy.schedule.afterDue);
  }
  expect(html).not.toContain("aria-pressed");
});

test("挪日期时标明选中日，原计划日不可选，提交期间不能再点", () => {
  const html = renderToStaticMarkup(
    <PhoneDates {...props} current="2026-12-29" selected="2027-01-02" />,
  );
  const buttons = html.match(/<button .*?<\/button>/g) ?? [];
  expect(buttons[0]).toContain("disabled");
  expect(buttons[4]).toContain('aria-pressed="true"');
  expect(buttons[4]).toContain('dateTime="2027-01-02"');
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  const busy = renderToStaticMarkup(<PhoneDates {...props} busy />);
  expect(busy.match(/disabled=/g)).toHaveLength(7);
});
