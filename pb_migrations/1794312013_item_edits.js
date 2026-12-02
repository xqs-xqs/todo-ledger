/// <reference path="../pb_data/types.d.ts" />

// v0.4 编辑历史（1.3）：item_edits，条目的几个字段每次被改之前是什么，给“查看过去某天”还原那天的样子。
// 由服务器在条目被改时记（pb_hooks/item_edits.js），不管从哪里改的都会记；接口上只能读，不能新增、改、删。
// 只在删除建错的条目、整条删除周期事项时随条目一起删（pb_hooks/deletion.js）。
// item 不设级联删除：和 events 一样，条目只能经删除接口连同它们一起删。

const LOGGED_IN = '@request.auth.id != ""';

migrate(
  (app) => {
    const items = app.findCollectionByNameOrId("items");
    const edits = new Collection({
      type: "base",
      name: "item_edits",
      listRule: LOGGED_IN,
      viewRule: LOGGED_IN,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: "item",
          type: "relation",
          collectionId: items.id,
          maxSelect: 1,
          required: true,
        },
        // 服务器收到这次修改的时间；属于哪一天由设备按日界线换算（钩子不知道设备在哪个时区）
        { name: "at", type: "date", required: true },
        // 这次变了的那几个字段改之前的值，比如 { "title": "旧标题", "note": "" }
        { name: "before", type: "json" },
        { name: "created", type: "autodate", onCreate: true },
      ],
      indexes: ["CREATE INDEX idx_item_edits_item ON item_edits (item, at)"],
    });
    app.save(edits);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("item_edits"));
  },
);
