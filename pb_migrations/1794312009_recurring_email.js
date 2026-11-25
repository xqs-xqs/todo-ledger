/// <reference path="../pb_data/types.d.ts" />

// v0.2 周期事项的邮件提醒（M37）：
// - 三项设置：开关（随时能关，不想收时关掉）、收件地址（空的不发）、每天几点检查（默认 09:00）。
//   发信的邮箱和授权码不在这里：在后台 Settings → Mail settings 里配（存在 PocketBase 自己的设置里，不进仓库）。
// - mail_log：每天发过（检查过）没有。同一天、同一个检查时间只做一次；改了检查时间当天按新时间再做一次。
//   只给钩子和后台用，接口上谁都读不到、写不了。

const DATE_TEXT = "^\\d{4}-\\d{2}-\\d{2}$";
const TIME_TEXT = "^([01]\\d|2[0-3]):[0-5]\\d$";

const DEFAULTS = {
  recurring_email_enabled: true,
  recurring_email_to: "",
  recurring_email_time: "09:00",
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

    const log = new Collection({
      type: "base",
      name: "mail_log",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        // 哪一种邮件（现在只有 recurring）
        { name: "kind", type: "text", required: true },
        // 哪天（按日界线算）、按哪个检查时间做的
        { name: "day", type: "text", required: true, pattern: DATE_TEXT },
        { name: "time", type: "text", required: true, pattern: TIME_TEXT },
        // 提醒了几条；0 是检查过、没有要提醒的，没发
        { name: "count", type: "number", onlyInt: true, min: 0 },
        { name: "created", type: "autodate", onCreate: true },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_mail_log_day ON mail_log (kind, day, time)",
      ],
    });
    app.save(log);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("mail_log"));
    for (const key of Object.keys(DEFAULTS)) {
      app.delete(app.findFirstRecordByData("settings", "key", key));
    }
  },
);
