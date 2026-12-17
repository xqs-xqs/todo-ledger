import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { ComposerContext } from "./composer";
import { FlickDesk } from "./FlickDesk";

function render(wide: boolean, date: string) {
  const days = {
    date,
    first: "2026-12-01",
    today: "2026-12-29",
    change: () => {},
  };
  return renderToStaticMarkup(
    <ComposerContext.Provider value={() => {}}>
      <FlickDesk days={days} items={[]} wide={wide}>
        <ul />
      </FlickDesk>
    </ComposerContext.Provider>,
  );
}

test("卡片日程的宽屏可直接在月历选日，空日程不显示接下来的列表", () => {
  const html = render(true, "2027-01-02");
  expect(html).toContain('role="grid"');
  expect(html).toContain('data-date="2027-01-31"');
  expect(html).not.toContain("card-dates");
  expect(html).not.toContain("card-upcoming");
});

test.each([
  ["2026-12-28", "2026-12-22", "2026-12-28"],
  ["2027-01-02", "2026-12-29", "2027-01-04"],
  ["2027-01-05", "2027-01-05", "2027-01-11"],
])("手机选中 %s 时展示以逻辑今天为基准的七天", (selected, first, last) => {
  const html = render(false, selected);
  expect(html).not.toContain("card-month");
  const strip = html.match(/<nav\b.*?<\/nav>/)?.[0] ?? "";
  const days = Array.from(
    strip.matchAll(/<time dateTime="([^"]+)"/g),
    ([, date]) => date,
  );
  expect(days).toHaveLength(7);
  expect(days[0]).toBe(first);
  expect(days.at(-1)).toBe(last);
  expect(strip.match(/aria-pressed="true"/g)).toHaveLength(1);
  expect(strip).toContain(`dateTime="${selected}"`);
});
