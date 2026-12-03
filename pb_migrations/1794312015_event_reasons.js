/// <reference path="../pb_data/types.d.ts" />

// v0.5 交代原因（2.1）：events 的标签从一个改成几个，字段名 tag 改成 tags；加 note（说明）。
// 已有的记录：PocketBase 改关联字段的“最多几个”时会把原来的值换成只有它一个的一组，没选标签的换成空的一组，
// 改名也带着数据（在 0.40.6 上试过，集成测试 tests/pb/event-reasons.test.ts 对照）。所以这里不另外转。
// 最多几个只防数据坏，不是规则：选几个标签在 domain 不限。
// 说明不设长度上限之外的规则；“标签和说明至少一样”在 domain（src/domain/reason.ts），服务器不复核。

const MAX_TAGS = 50;

migrate(
  (app) => {
    const events = app.findCollectionByNameOrId("events");
    const tag = events.fields.getByName("tag");
    tag.name = "tags";
    tag.maxSelect = MAX_TAGS;
    // 放在 tags 后面
    events.fields.addAt(
      events.fields.fieldNames().indexOf("tags") + 1,
      new TextField({ name: "note" }),
    );
    app.save(events);
  },
  (app) => {
    // 退回去时每条只留第一个标签，说明丢掉
    const events = app.findCollectionByNameOrId("events");
    events.fields.removeByName("note");
    const tags = events.fields.getByName("tags");
    tags.name = "tag";
    tags.maxSelect = 1;
    app.save(events);
  },
);
