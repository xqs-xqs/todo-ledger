/// <reference path="../pb_data/types.d.ts" />

// v0.1 用到的默认设置，数值见 docs/PRD.md“设置项一览”。
// v0.2 的设置（过期天数、续期上限等）到时用新的迁移加行。

const DEFAULTS = {
  day_boundary: "04:00", // 日界线
  review_reminder_time: "22:30", // 收尾提醒
  daily_limit: 8, // 每日上限
  defer_threshold: 3, // 达到这个数后不能顺延
  defer_basis: "delay_days", // 阈值依据：delay_days 拖延天数 / defer_streak 连续顺延次数
  delay_levels: [1, 3, 7], // 拖延变色：黄、橙、红各从第几天起
  pool_full_list_size: 5, // 池满时列出的旧条目数
  pool_limits: {
    unscheduled: 20,
    question: 30,
    ponder: 15,
    ask_ai: 20,
    answer: 15,
    video: 20,
    article: 20,
    want: 10,
    buy: 15,
    idea: 50,
  },
};

migrate(
  (app) => {
    const settings = app.findCollectionByNameOrId("settings");
    for (const key of Object.keys(DEFAULTS)) {
      const record = new Record(settings);
      record.set("key", key);
      record.set("value", DEFAULTS[key]);
      app.save(record);
    }
  },
  (app) => {
    for (const key of Object.keys(DEFAULTS)) {
      app.delete(app.findFirstRecordByData("settings", "key", key));
    }
  },
);
