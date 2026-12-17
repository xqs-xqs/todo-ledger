import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { copy } from "@/copy";
import { availableView } from "@/features/home/views";
import { DESIGNS } from "@/lib/theme";

import { QuietHeader } from "./QuietHeader";

test.each([false, true])(
  "所有日常页面都可直接进入本周和事项池，宽屏为 %s",
  (wide) => {
    for (const page of ["today", "week", "pools", "weekly"] as const) {
      const html = renderToStaticMarkup(
        <QuietHeader page={page} wide={wide} go={() => {}} search={() => {}} />,
      );
      const nav = html.match(/<nav\b.*?<\/nav>/)?.[0] ?? "";
      for (const label of [
        copy.scheduleModes.today,
        copy.scheduleModes.week,
        copy.views.pools,
        copy.weekly.title,
      ]) {
        expect(nav).toContain(label);
      }
      expect(nav.includes(copy.views.combo)).toBe(wide);
      expect(nav.match(/aria-current="page"/g)).toHaveLength(1);
      expect(html).not.toContain('name="appearance"');
    }
  },
);

test("旧设备停在组合页时，窄屏从事项池点按排期，原版仍按原先的方式打开日程", () => {
  for (const design of DESIGNS) {
    expect(availableView("combo", false, design)).toBe("pools");
    expect(availableView("combo", true, design)).toBe("combo");
    for (const view of ["schedule", "pools"] as const)
      expect(availableView(view, false, design)).toBe(view);
  }
  expect(availableView("combo", false, "original")).toBe("schedule");
});
