/// <reference path="../pb_data/types.d.ts" />

// v0.4 进度（1.6）：items 加 target_count（目标数）、done_count（已完成数），都是非负整数，不传就是 0。
// 目标数是 0 就是没设进度。已完成数可以超过目标数；目标数清空时已完成数一起清空，这条规则在 domain（progress.ts）。
// 编辑历史（item_edits）也记这两项，见 pb_hooks/item_edits.js。已有的条目都是 0，不补。

migrate(
  (app) => {
    const items = app.findCollectionByNameOrId("items");
    // 放在 done_date 后面
    const position = items.fields.fieldNames().indexOf("done_date") + 1;
    items.fields.addAt(
      position,
      new NumberField({ name: "target_count", onlyInt: true, min: 0 }),
    );
    items.fields.addAt(
      position + 1,
      new NumberField({ name: "done_count", onlyInt: true, min: 0 }),
    );
    app.save(items);
  },
  (app) => {
    const items = app.findCollectionByNameOrId("items");
    items.fields.removeByName("target_count");
    items.fields.removeByName("done_count");
    app.save(items);
  },
);
