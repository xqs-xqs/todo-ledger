import { expect, test } from "vitest";

import type { Recurring } from "@/domain/types";

import {
  draftInput,
  draftNextDue,
  draftOf,
  draftRule,
  emptyDraft,
  isRecurringDraft,
} from "./draft";

const TODAY = "2026-11-10";

test("空表单：每月，提前天数取设置的默认值", () => {
  expect(emptyDraft([3, 1])).toMatchObject({ kind: "monthly", remind: "3, 1" });
  expect(isRecurringDraft(emptyDraft([]))).toBe(true);
  expect(isRecurringDraft({ ...emptyDraft([]), kind: "weekly" })).toBe(false);
  expect(isRecurringDraft({ name: "房租" })).toBe(false);
});

test("规则按选的周期读对应的格子，没填完或不对是 null", () => {
  const draft = { ...emptyDraft([]), day: "13", month: "2", everyDays: "90" };
  expect(draftRule(draft)).toEqual({ kind: "monthly", day: 13 });
  expect(draftRule({ ...draft, kind: "yearly" })).toEqual({
    kind: "yearly",
    month: 2,
    day: 13,
  });
  expect(draftRule({ ...draft, kind: "every_days" })).toEqual({
    kind: "every_days",
    days: 90,
  });
  expect(draftRule({ ...draft, day: "" })).toBeNull();
  expect(draftRule({ ...draft, day: "1.5" })).toBeNull();
  expect(draftRule({ ...draft, kind: "yearly", month: "4", day: "31" })).toBe(
    null,
  );
});

test("到期日：没自己选过跟着规则算，选过的用选的", () => {
  const draft = { ...emptyDraft([]), day: "13" };
  expect(draftNextDue(draft, TODAY)).toBe("2026-11-13");
  expect(draftNextDue({ ...draft, day: "9" }, TODAY)).toBe("2026-12-09");
  expect(draftNextDue({ ...draft, nextDue: "2026-11-20" }, TODAY)).toBe(
    "2026-11-20",
  );
  expect(draftNextDue({ ...draft, day: "" }, TODAY)).toBe("");
});

test("换成 domain 的输入；规则、提前天数不对给出原因", () => {
  const draft = { ...emptyDraft([3, 1]), name: "房租", day: "13", note: "x" };
  expect(draftInput(draft, TODAY)).toEqual({
    name: "房租",
    rule: { kind: "monthly", day: 13 },
    next_due: "2026-11-13",
    remind_days: [3, 1],
    note: "x",
  });
  expect(draftInput({ ...draft, day: "" }, TODAY)).toBe("invalid_rule");
  expect(draftInput({ ...draft, remind: "三" }, TODAY)).toBe(
    "invalid_remind_days",
  );
});

test("编辑时从已有的填好，换回来不变", () => {
  const recurring: Recurring = {
    id: "r1",
    name: "车险",
    rule: { kind: "yearly", month: 3, day: 1 },
    next_due: "2027-03-01",
    remind_days: [30, 7],
    note: "",
    stopped: false,
    version: 0,
  };
  const draft = draftOf(recurring);
  expect(draft).toMatchObject({ month: "3", day: "1", remind: "30, 7" });
  expect(draftInput(draft, TODAY)).toEqual({
    name: "车险",
    rule: recurring.rule,
    next_due: "2027-03-01",
    remind_days: [30, 7],
    note: "",
  });
});
