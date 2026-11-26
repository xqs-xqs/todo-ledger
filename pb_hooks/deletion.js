/// <reference path="../pb_data/types.d.ts" />

// 删除建错的条目（v0.3，M52）：能不能删、连同操作记录一起删。deletion.pb.js 的接口用它。
// 规则和 src/domain/deletion.ts 的 deleteBlocker 一致，由集成测试对照（tests/pb/deletion.test.ts）。

/** 拒绝时按 PocketBase 字段错误的格式返回，和 items_checks.js 一样：data.<字段>.code 是给应用认的标识 */
const refuse = (status, code, message) =>
  new ApiError(status, message, {
    item: new ValidationError(code, message),
  });

/** 这一条的全部操作记录 */
function eventsOf(app, itemId) {
  return app.findRecordsByFilter("events", "item = {:item}", "", 0, 0, {
    item: itemId,
  });
}

/** 为什么不能删（和 domain 的 DeleteBlocker 同样的标识），能删是 null */
function deleteBlocker(item, events) {
  if (item.getString("recurring") !== "") return "recurring_item";
  const actions = events.map((event) => event.getString("action")).sort();
  const only = (...expected) =>
    actions.length === expected.length &&
    actions.every((action, index) => action === expected[index]);
  const state = item.getString("state");
  if (only("create") && (state === "pooled" || state === "scheduled")) {
    return null;
  }
  if (only("abandon", "create") && state === "abandoned") return null;
  return "processed";
}

module.exports = {
  deleteBlocker,

  /**
   * 在事务里核对后删掉一条：先删操作记录（它们的 item 必填、指向它），再删条目。
   * 不能删时抛错：处理过的是 409（多半是别处刚处理过，应用按“别处改过”刷新），周期事项的那一期是 400。
   */
  deleteItem(txApp, itemId) {
    // 不在的条目：findRecordById 抛 404，应用同样按“别处改过”处理
    const item = txApp.findRecordById("items", itemId);
    const events = eventsOf(txApp, itemId);
    const blocker = deleteBlocker(item, events);
    if (blocker === "recurring_item") {
      throw refuse(
        400,
        "recurring_item",
        "A recurring period is deleted with its recurring item.",
      );
    }
    if (blocker !== null) {
      throw refuse(
        409,
        "not_deletable",
        "Only items that were never handled can be deleted.",
      );
    }
    for (const event of events) txApp.delete(event);
    // 走正常的删除：别的设备开着的会收到推送，按“记录不在了”刷新
    txApp.delete(item);
  },
};
