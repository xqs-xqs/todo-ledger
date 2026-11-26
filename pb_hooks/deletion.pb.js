/// <reference path="../pb_data/types.d.ts" />

// 删除建错的条目（v0.3，M52）：POST /api/items/delete，请求体 { id }。
// 只有建了以后没处理过的（只有一条“新建”记录）、误放弃的（只有“新建”“放弃”两条）能删，
// 条目和它的操作记录在一个事务里一起删，不留痕（规则见 deletion.js 和 src/domain/deletion.ts）。
// items 和 events 在接口上照旧不能删（deleteRule 是 null），只有这里能删。
// 不要求带版本号：要防的是“别处刚处理过”，那样会多一条操作记录，核对时就拦下了；
// 别处只改了标题、备注（不记操作记录）的，删掉照样是本意。

routerAdd(
  "POST",
  "/api/items/delete",
  (e) => {
    const body = e.requestInfo().body;
    const id = typeof body.id === "string" ? body.id : "";
    if (id === "") throw new BadRequestError("id is required.");
    e.app.runInTransaction((txApp) => {
      require(`${__hooks}/deletion.js`).deleteItem(txApp, id);
    });
    return e.json(200, { id });
  },
  $apis.requireAuth("users"),
);
