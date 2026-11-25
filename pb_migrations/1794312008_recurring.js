/// <reference path="../pb_data/types.d.ts" />

// v0.2 周期事项（M34）：
// - items 加 recurring：进了日程的那一期指向它的周期事项，其余是空的。
// - recurring 加 stopped（停用：不再进日程、不发邮件，能恢复）和 version（乐观锁，和 items 一样由钩子 +1）。
//   周期事项不能删，停用代替删除。
// - 一项设置：新建周期事项时默认提前几天提醒（PRD“设置项一览”：提前 3 天和 1 天）。

const DEFAULTS = {
  recurring_remind_days: [3, 1],
};

migrate(
  (app) => {
    const recurring = app.findCollectionByNameOrId("recurring");
    // 放在 note 后面
    const position = recurring.fields.fieldNames().indexOf("note") + 1;
    recurring.fields.addAt(position, new BoolField({ name: "stopped" }));
    recurring.fields.addAt(
      position + 1,
      new NumberField({ name: "version", onlyInt: true, min: 0 }),
    );
    app.save(recurring);

    const items = app.findCollectionByNameOrId("items");
    // 放在 parent 后面、version 前面
    items.fields.addAt(
      items.fields.fieldNames().indexOf("version"),
      new RelationField({
        name: "recurring",
        collectionId: recurring.id,
        maxSelect: 1,
      }),
    );
    app.save(items);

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
    const items = app.findCollectionByNameOrId("items");
    items.fields.removeByName("recurring");
    app.save(items);
    const recurring = app.findCollectionByNameOrId("recurring");
    recurring.fields.removeByName("stopped");
    recurring.fields.removeByName("version");
    app.save(recurring);
  },
);
