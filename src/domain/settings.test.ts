import { describe, expect, test } from "vitest";

import {
  LATEST_DAY_BOUNDARY,
  SETTING_FIELDS,
  draftFields,
  draftText,
  editSetting,
  fieldText,
  isSettingsDraft,
  poolExpiryField,
  poolLimitField,
  saveSettings,
  settingProblems,
  withoutFields,
  type SettingsDraft,
} from "./settings";
import type { Settings } from "./types";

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

/** 按顺序改几格 */
const edits = (
  pairs: [Parameters<typeof editSetting>[2], string][],
  current = SETTINGS,
): SettingsDraft =>
  pairs.reduce<SettingsDraft>(
    (draft, [field, text]) => editSetting(draft, current, field, text),
    {},
  );

describe("格子和草稿", () => {
  test("每一项设置都有格子：拖延变色三档、池子上限和过期天数每池一格", () => {
    expect(SETTING_FIELDS).toHaveLength(13 + 3 + 10 + 10);
    expect(fieldText(SETTINGS, "delay_levels.1")).toBe("3");
    expect(fieldText(SETTINGS, poolLimitField("buy"))).toBe("15");
    expect(fieldText(SETTINGS, poolExpiryField("buy"))).toBe("30");
    expect(fieldText(SETTINGS, "defer_basis")).toBe("delay_days");
  });

  test("周期事项默认提前提醒：写成“3, 1”，保存时换回从大到小的天数", () => {
    expect(fieldText(SETTINGS, "recurring_remind_days")).toBe("3, 1");
    expect(
      saveSettings(edits([["recurring_remind_days", "1，7 3"]]), SETTINGS),
    ).toEqual({
      ok: true,
      changes: [{ key: "recurring_remind_days", value: [7, 3, 1] }],
    });
    expect(
      settingProblems(edits([["recurring_remind_days", "3, x"]]), SETTINGS),
    ).toEqual({ recurring_remind_days: { code: "remind_days" } });
    // 空着是不提前，到期那天才进日程
    expect(
      saveSettings(edits([["recurring_remind_days", ""]]), SETTINGS),
    ).toEqual({
      ok: true,
      changes: [{ key: "recurring_remind_days", value: [] }],
    });
  });

  test("邮件提醒：开关存成 true / false，收件邮箱空着是不发、不像地址的标出来，时间和收尾提醒一样", () => {
    expect(fieldText(SETTINGS, "recurring_email_enabled")).toBe("true");
    expect(
      saveSettings(
        edits([
          ["recurring_email_enabled", "false"],
          ["recurring_email_to", " me@163.com "],
          ["recurring_email_time", "08:30"],
        ]),
        SETTINGS,
      ),
    ).toEqual({
      ok: true,
      changes: [
        { key: "recurring_email_enabled", value: false },
        { key: "recurring_email_to", value: "me@163.com" },
        { key: "recurring_email_time", value: "08:30" },
      ],
    });
    expect(
      settingProblems(
        edits([
          ["recurring_email_to", "me@163"],
          ["recurring_email_time", "25:00"],
          ["recurring_email_enabled", "yes"],
        ]),
        SETTINGS,
      ),
    ).toEqual({
      recurring_email_to: { code: "email" },
      recurring_email_time: { code: "time" },
      recurring_email_enabled: { code: "choice" },
    });
  });

  test("截止日期提前几天：0–30 天，0 是截止当天才进日程", () => {
    expect(fieldText(SETTINGS, "due_lead_days")).toBe("3");
    expect(saveSettings(edits([["due_lead_days", "0"]]), SETTINGS)).toEqual({
      ok: true,
      changes: [{ key: "due_lead_days", value: 0 }],
    });
    expect(settingProblems(edits([["due_lead_days", "31"]]), SETTINGS)).toEqual(
      { due_lead_days: { code: "range", min: 0, max: 30 } },
    );
  });

  test("周报在星期几：0（星期日）到 6（星期六），存成数", () => {
    expect(fieldText(SETTINGS, "weekly_report_day")).toBe("0");
    expect(saveSettings(edits([["weekly_report_day", "5"]]), SETTINGS)).toEqual(
      { ok: true, changes: [{ key: "weekly_report_day", value: 5 }] },
    );
    expect(
      settingProblems(edits([["weekly_report_day", "7"]]), SETTINGS),
    ).toEqual({ weekly_report_day: { code: "choice" } });
  });

  test("续期上限：不限（null）的格子是空的", () => {
    expect(fieldText(SETTINGS, "renew_limit")).toBe("");
    expect(fieldText({ ...SETTINGS, renew_limit: 3 }, "renew_limit")).toBe("3");
  });

  test("改过的格子显示填的，记下开始改时的值；没改的显示现在的设置，别处改了跟着变", () => {
    const draft = edits([["daily_limit", "10"]]);
    expect(draft).toEqual({ daily_limit: { base: "8", text: "10" } });

    const elsewhere = { ...SETTINGS, daily_limit: 6, defer_threshold: 4 };
    expect(draftText(draft, elsewhere, "daily_limit")).toBe("10");
    expect(draftText(draft, elsewhere, "defer_threshold")).toBe("4");
  });

  test("同一格改了几次，开始改时的值不变；改回原样就不算改过", () => {
    const draft = edits([
      ["daily_limit", "1"],
      ["daily_limit", "12"],
    ]);
    expect(draft.daily_limit).toEqual({ base: "8", text: "12" });
    expect(editSetting(draft, SETTINGS, "daily_limit", "8")).toEqual({});
  });

  test("draftFields 按设置页的先后列出改过的；withoutFields 去掉几格", () => {
    const draft = edits([
      [poolLimitField("buy"), "9"],
      ["day_boundary", "03:00"],
    ]);
    expect(draftFields(draft)).toEqual(["day_boundary", "pool_limits.buy"]);
    expect(draftFields(withoutFields(draft, ["day_boundary"]))).toEqual([
      "pool_limits.buy",
    ]);
  });
});

describe("settingProblems", () => {
  test("默认设置没有问题", () => {
    expect(settingProblems({}, SETTINGS)).toEqual({});
  });

  test("数字格子：要整数，并且在范围里", () => {
    const problems = settingProblems(
      edits([
        ["daily_limit", "0"],
        ["defer_threshold", "2.5"],
        ["pool_full_list_size", ""],
        [poolLimitField("idea"), "201"],
        [poolLimitField("buy"), "200"],
        [poolExpiryField("idea"), "0"],
        [poolExpiryField("buy"), "365"],
        ["renew_limit", "100"],
      ]),
      SETTINGS,
    );
    expect(problems).toEqual({
      daily_limit: { code: "range", min: 1, max: 99 },
      defer_threshold: { code: "range", min: 1, max: 99 },
      pool_full_list_size: { code: "range", min: 1, max: 50 },
      "pool_limits.idea": { code: "range", min: 1, max: 200 },
      "pool_expiry_days.idea": { code: "range", min: 1, max: 365 },
      renew_limit: { code: "range", min: 1, max: 99 },
    });
  });

  test("续期上限空着是不限，别的数字格子空着不行", () => {
    const limited = { ...SETTINGS, renew_limit: 3 };
    expect(
      settingProblems(edits([["renew_limit", " "]], limited), limited),
    ).toEqual({});
  });

  test("前后的空格不算错", () => {
    expect(settingProblems(edits([["daily_limit", " 10 "]]), SETTINGS)).toEqual(
      {},
    );
  });

  test(`日界线：要是时间，最晚 ${LATEST_DAY_BOUNDARY}；收尾提醒什么时间都行`, () => {
    expect(
      settingProblems(
        edits([
          ["day_boundary", "12:01"],
          ["review_reminder_time", "23:59"],
        ]),
        SETTINGS,
      ),
    ).toEqual({
      day_boundary: { code: "late_boundary", latest: LATEST_DAY_BOUNDARY },
    });
    expect(
      settingProblems(edits([["day_boundary", "00:00"]]), SETTINGS),
    ).toEqual({});
    expect(
      settingProblems(edits([["day_boundary", LATEST_DAY_BOUNDARY]]), SETTINGS),
    ).toEqual({});
    expect(
      settingProblems(edits([["review_reminder_time", ""]]), SETTINGS),
    ).toEqual({ review_reminder_time: { code: "time" } });
  });

  test("拖延变色：黄、橙、红一档比一档晚，不对的那一档标出来", () => {
    expect(settingProblems(edits([["delay_levels.1", "1"]]), SETTINGS)).toEqual(
      { "delay_levels.1": { code: "level_order" } },
    );
    expect(settingProblems(edits([["delay_levels.2", "2"]]), SETTINGS)).toEqual(
      { "delay_levels.2": { code: "level_order" } },
    );
    // 前一档本身填错了，就不比先后
    expect(settingProblems(edits([["delay_levels.0", "x"]]), SETTINGS)).toEqual(
      { "delay_levels.0": { code: "range", min: 1, max: 365 } },
    );
  });

  test("没改的格子也查：在后台改出范围的，设置页上也看得出来", () => {
    expect(settingProblems({}, { ...SETTINGS, daily_limit: 0 })).toEqual({
      daily_limit: { code: "range", min: 1, max: 99 },
    });
  });

  test("阈值依据只认两种", () => {
    expect(
      settingProblems(edits([["defer_basis", "defer_streak"]]), SETTINGS),
    ).toEqual({});
    expect(
      settingProblems(edits([["defer_basis", "streak"]]), SETTINGS),
    ).toEqual({ defer_basis: { code: "choice" } });
  });
});

describe("saveSettings", () => {
  test("只返回值变了的几项，换成设置的类型；池子上限、拖延变色整项返回", () => {
    const result = saveSettings(
      edits([
        ["daily_limit", "10"],
        ["defer_basis", "defer_streak"],
        ["delay_levels.2", "10"],
        [poolLimitField("buy"), "9"],
      ]),
      SETTINGS,
    );
    expect(result).toEqual({
      ok: true,
      changes: [
        { key: "daily_limit", value: 10 },
        { key: "defer_basis", value: "defer_streak" },
        { key: "delay_levels", value: [1, 3, 10] },
        { key: "pool_limits", value: { ...SETTINGS.pool_limits, buy: 9 } },
      ],
    });
  });

  test("过期天数整项返回；续期上限清空是不限（null），填了数字是开启", () => {
    expect(
      saveSettings(
        edits([
          [poolExpiryField("idea"), "60"],
          ["renew_limit", "3"],
        ]),
        SETTINGS,
      ),
    ).toEqual({
      ok: true,
      changes: [
        {
          key: "pool_expiry_days",
          value: { ...SETTINGS.pool_expiry_days, idea: 60 },
        },
        { key: "renew_limit", value: 3 },
      ],
    });

    const limited = { ...SETTINGS, renew_limit: 3 };
    expect(
      saveSettings(edits([["renew_limit", ""]], limited), limited),
    ).toEqual({
      ok: true,
      changes: [{ key: "renew_limit", value: null }],
    });
  });

  test("改了池子上限，别处改了同一个池子的过期天数：两项各管各的，合并", () => {
    const draft = edits([[poolLimitField("buy"), "9"]]);
    const latest = {
      ...SETTINGS,
      pool_expiry_days: { ...SETTINGS.pool_expiry_days, buy: 7 },
    };
    expect(saveSettings(draft, latest)).toEqual({
      ok: true,
      changes: [
        { key: "pool_limits", value: { ...SETTINGS.pool_limits, buy: 9 } },
      ],
    });
  });

  test("填法不同但值一样（08 和 8）：没有要写的", () => {
    expect(saveSettings(edits([["daily_limit", "08"]]), SETTINGS)).toEqual({
      ok: true,
      changes: [],
    });
  });

  test("改过的格子在别处已经变了：拒绝，列出是哪几格", () => {
    const draft = edits([
      ["daily_limit", "10"],
      ["defer_threshold", "4"],
    ]);
    const latest = { ...SETTINGS, daily_limit: 6 };
    expect(saveSettings(draft, latest)).toEqual({
      ok: false,
      reason: "stale",
      fields: ["daily_limit"],
    });
  });

  test("别处改的是别的格子：合并，不会被这次保存盖掉（同一项里的另一个池子也一样）", () => {
    const draft = edits([[poolLimitField("buy"), "9"]]);
    const latest = {
      ...SETTINGS,
      daily_limit: 6,
      pool_limits: { ...SETTINGS.pool_limits, idea: 60 },
    };
    expect(saveSettings(draft, latest)).toEqual({
      ok: true,
      changes: [
        {
          key: "pool_limits",
          value: { ...SETTINGS.pool_limits, idea: 60, buy: 9 },
        },
      ],
    });
  });

  test("有格子填得不对：拒绝", () => {
    expect(saveSettings(edits([["daily_limit", "0"]]), SETTINGS)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });
});

describe("isSettingsDraft", () => {
  test("认得自己存的草稿", () => {
    expect(isSettingsDraft({})).toBe(true);
    expect(isSettingsDraft(edits([["daily_limit", "10"]]))).toBe(true);
  });

  test("不认的：不是对象、格子名不认识、缺 base 或 text", () => {
    expect(isSettingsDraft(null)).toBe(false);
    expect(isSettingsDraft([])).toBe(false);
    expect(isSettingsDraft({ nope: { base: "1", text: "2" } })).toBe(false);
    expect(isSettingsDraft({ daily_limit: { text: "2" } })).toBe(false);
    expect(isSettingsDraft({ daily_limit: "10" })).toBe(false);
  });
});
