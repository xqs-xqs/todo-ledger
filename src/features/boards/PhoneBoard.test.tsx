import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { copy } from "@/copy";
import { POOLS, type Pool } from "@/domain/types";
import {
  DEFAULT_LAYOUT,
  moveColumn,
  toggleColumn,
} from "@/features/pools/boardColumns";
import { weekDays } from "@/features/today/week";
import { DESIGNS } from "@/lib/theme";

import { daySections, poolSections } from "./model";
import { PhoneIndex } from "./PhoneBoard";

const today = "2026-12-29";

test("手机日期索引覆盖跨年的整周，满额日期仍能定位", () => {
  const dates = weekDays(today);
  const sections = daySections(dates, today, { daily_limit: 1 }, [
    { state: "scheduled", planned_date: today },
  ]);
  const html = renderToStaticMarkup(
    <PhoneIndex sections={sections} week style="page" />,
  );
  expect(html.match(/aria-current="date"/g)).toHaveLength(1);
  expect(html.match(/<button /g)).toHaveLength(7);
  for (const day of dates)
    expect(html).toContain(`aria-controls="section-${day}"`);
  expect(html).toContain(copy.overview.full);
  expect(html).not.toContain("disabled");
});

test.each(DESIGNS)(
  "%s 的手机事项池目录与实际分组同序，包括空池和周期事项",
  (style) => {
    const settings = {
      pool_limits: Object.fromEntries(POOLS.map((id) => [id, 20])) as Record<
        Pool,
        number
      >,
    };
    const custom = toggleColumn(
      moveColumn(DEFAULT_LAYOUT, "question", -1),
      "idea",
    );
    for (const layout of [DEFAULT_LAYOUT, custom]) {
      const sections = poolSections(layout, settings, [], [{ stopped: false }]);
      const html = renderToStaticMarkup(
        <PhoneIndex sections={sections} week={false} style={style} />,
      );
      const targets = Array.from(
        html.matchAll(/aria-controls="section-([^"]+)"/g),
        ([, id]) => id,
      );
      expect(targets).toEqual(sections.map((s) => s.id));
      expect(targets).toContain("recurring");
      expect(html).toContain(copy.overview.active(1));
      expect(html).not.toContain("aria-pressed");
    }
  },
);
