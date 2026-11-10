/// <reference path="../pb_data/types.d.ts" />

// items 加“完成日期”：完成那天（按日界线算），取消完成时清空。
// 今天列表靠它找出“今天做完的”，已完成任务的拖延天数也定格在这一天。

migrate(
  (app) => {
    const items = app.findCollectionByNameOrId("items");
    const position = items.fields.fieldNames().indexOf("reschedule_count");
    items.fields.addAt(
      position,
      new TextField({
        name: "done_date",
        pattern: "^\\d{4}-\\d{2}-\\d{2}$",
      }),
    );
    app.save(items);
  },
  (app) => {
    const items = app.findCollectionByNameOrId("items");
    items.fields.removeByName("done_date");
    app.save(items);
  },
);
