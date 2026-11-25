/// <reference path="../pb_data/types.d.ts" />

// v0.2 周报（M39）：“周报在星期几”，0 是星期日、6 是星期六，默认星期日。
// 这天晚上的收尾多一步看周报；周报的一周是截至这天的 7 天。

migrate(
  (app) => {
    const settings = app.findCollectionByNameOrId("settings");
    const record = new Record(settings);
    record.set("key", "weekly_report_day");
    record.set("value", 0);
    app.save(record);
  },
  (app) => {
    app.delete(
      app.findFirstRecordByData("settings", "key", "weekly_report_day"),
    );
  },
);
