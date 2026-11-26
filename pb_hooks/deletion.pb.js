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

// 整条删除周期事项（v0.3，M54）：POST /api/recurring/delete，请求体 { id }。停用的也能删。
// 日程里没动过的那一期一起删；以前做完、放弃的几期，和挪过日期的那一期留着，不再算是它的（见 deletion.js）。
// recurring 在接口上照旧不能删（deleteRule 是 null），只有这里能删。不要求带版本号：
// 别处刚把一期排进日程、刚改了名字，都不改变“要删掉它”的本意，各期怎么处理在事务里按当时的记录定。
routerAdd(
  "POST",
  "/api/recurring/delete",
  (e) => {
    const body = e.requestInfo().body;
    const id = typeof body.id === "string" ? body.id : "";
    if (id === "") throw new BadRequestError("id is required.");
    let result = { removed: 0, kept: 0 };
    e.app.runInTransaction((txApp) => {
      result = require(`${__hooks}/deletion.js`).deleteRecurring(txApp, id);
    });
    return e.json(200, result);
  },
  $apis.requireAuth("users"),
);
