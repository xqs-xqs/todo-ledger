/// <reference path="../pb_data/types.d.ts" />

// 条目写入时，服务器再把几道关：版本号乐观锁、每日上限、池子的名额上限、
// 同一个周期事项同时只有一期在日程里（v0.2）。改了标题、备注这几样的，顺带记编辑历史（v0.4，item_edits.js）。
// 只管经接口来的请求，应用和后台都算；batch 里的每一步也会经过这里。
// 每个处理函数单独运行，看不到文件里别的变量，共用的检查放在 items_checks.js 里用 require 取。

onRecordCreateRequest((e) => {
  require(`${__hooks}/items_checks.js`).inTransaction(e, (checks) => {
    // 同一个 id 已经存过：是重试（上一次其实存上了，回复丢了；或者离线新增补传了两遍）。
    // 不再数名额，交给 PocketBase 报 id 重复，应用认作已经存上；不然那天后来满了，会报“满了”，
    // 应用以为没存上（见 hard-problems.md）
    if (checks.alreadyExists(e)) return;
    checks.checkDailyLimit(e);
    checks.checkPoolLimit(e);
    checks.checkOneActivePeriod(e);
  });
}, "items");

onRecordUpdateRequest((e) => {
  require(`${__hooks}/items_checks.js`).inTransaction(e, (checks) => {
    checks.checkVersion(e);
    checks.checkDailyLimit(e);
    checks.checkPoolLimit(e);
    checks.checkOneActivePeriod(e);
    // 编辑历史（v0.4）：改之前的值要在保存前取，记录在保存后、同一个事务里写
    const edits = require(`${__hooks}/item_edits.js`);
    const before = edits.changedBefore(e.record);
    return before && ((txApp) => edits.save(txApp, e.record.id, before));
  });
}, "items");
