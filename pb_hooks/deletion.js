/// <reference path="../pb_data/types.d.ts" />

// 删除建错的条目（v0.3，M52）：能不能删、连同操作记录一起删。deletion.pb.js 的接口用它。
// 整条删除周期事项（M54）：日程里没动过的那一期一起删，别的几期留着、不再指向它。
// 规则和 src/domain/deletion.ts 的 deleteBlocker、recurringDeletion 一致，由集成测试对照（tests/pb/deletion.test.ts）。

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

/** 建了以后没处理过：只有一条“新建”记录，还在池子里或日程里（domain 的 isUntouched） */
function isUntouched(item, events) {
  const state = item.getString("state");
  return (
    (state === "pooled" || state === "scheduled") &&
    events.length === 1 &&
    events[0].getString("action") === "create"
  );
}

/** 为什么不能删（和 domain 的 DeleteBlocker 同样的标识），能删是 null */
function deleteBlocker(item, events) {
  if (item.getString("recurring") !== "") return "recurring_item";
  if (isUntouched(item, events)) return null;
  const actions = events.map((event) => event.getString("action")).sort();
  const misAbandoned =
    item.getString("state") === "abandoned" &&
    actions.length === 2 &&
    actions[0] === "abandon" &&
    actions[1] === "create";
  return misAbandoned ? null : "processed";
}

/**
 * 先删操作记录和编辑历史（v0.4；它们的 item 必填、指向它），再删条目。
 * 走正常的删除：别的设备开着的会收到推送
 */
function deleteWithEvents(txApp, item, events) {
  for (const event of events) txApp.delete(event);
  const edits = txApp.findRecordsByFilter(
    "item_edits",
    "item = {:item}",
    "",
    0,
    0,
    { item: item.id },
  );
  for (const edit of edits) txApp.delete(edit);
  txApp.delete(item);
}

module.exports = {
  deleteBlocker,

  /**
   * 在事务里核对后删掉一条：先删操作记录和编辑历史（它们的 item 必填、指向它），再删条目。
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
    deleteWithEvents(txApp, item, events);
  },

  /**
   * 在事务里整条删掉一个周期事项（M54）。它的各期：日程里没动过的那一期（只有新建记录）连同记录一起删；
   * 别的（以前做完、放弃的，挪过日期的那一期）清掉 recurring、版本号 +1（别的设备拿着旧版本改它会冲突，
   * 重新取到的就是普通任务），留着当记录。最后删周期事项本身。返回删了几期、留下几期。
   * 不在的周期事项：findRecordById 抛 404，应用按“别处改过”处理。
   */
  deleteRecurring(txApp, recurringId) {
    const recurring = txApp.findRecordById("recurring", recurringId);
    const instances = txApp.findRecordsByFilter(
      "items",
      "recurring = {:recurring}",
      "",
      0,
      0,
      { recurring: recurringId },
    );
    let removed = 0;
    for (const item of instances) {
      const events = eventsOf(txApp, item.id);
      if (isUntouched(item, events)) {
        deleteWithEvents(txApp, item, events);
        removed += 1;
      } else {
        item.set("recurring", "");
        item.set("version", item.getInt("version") + 1);
        txApp.save(item);
      }
    }
    txApp.delete(recurring);
    return { removed, kept: instances.length - removed };
  },
};
