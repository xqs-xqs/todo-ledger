import { expect, test } from "vitest";

import { copy } from "./copy";

test("周期事项的提前提醒：0 写“到期那天”（v0.5 1.3）", () => {
  const remind = copy.recurring.remind;
  expect(remind([])).toBe("到期那天才进日程");
  expect(remind([3, 1])).toBe("提前 3、1 天提醒");
  expect(remind([0])).toBe("到期那天提醒");
  expect(remind([3, 0])).toBe("提前 3 天、到期那天提醒");
  expect(remind([7, 3, 0])).toBe("提前 7、3 天、到期那天提醒");
});
