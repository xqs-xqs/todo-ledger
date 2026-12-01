/// <reference path="../pb_data/types.d.ts" />

// 编辑历史（v0.4 1.3）：条目被改时，把下面几个字段里变了的那几项改之前的值记进 item_edits。
// 在钩子里记、不在界面上记：编辑、勾清单、改进度、放回时清空截止日期、在后台直接改都会改这几个字段，
// 界面各处自己写一份容易漏；钩子和条目的修改在同一个事务里，改了就一定有记录。
// 只记改之前的值：某一天的值 = 那天以后第一次改它时记下的旧值，那天以后没改过就是现在的值。
// 版本号、顺序、状态、计划日期、原定日期这些不记：它们由操作记录管，或者不用还原。

/** 记哪些字段（target_count、done_count 是 v0.4 1.6 加的进度） */
const TRACKED = [
  "title",
  "note",
  "url",
  "platform",
  "due_date",
  "target_count",
  "done_count",
];

module.exports = {
  TRACKED,

  /** 这次更新里变了的那几项改之前的值；一项都没变是 null。要在保存之前调用（original 是库里的那份） */
  changedBefore(record) {
    const original = record.original();
    const before = {};
    let changed = false;
    for (const field of TRACKED) {
      const previous = original.get(field);
      if (previous !== record.get(field)) {
        before[field] = previous;
        changed = true;
      }
    }
    return changed ? before : null;
  },

  /** 在同一个事务里新增一条编辑历史 */
  save(txApp, itemId, before) {
    const record = new Record(txApp.findCollectionByNameOrId("item_edits"));
    record.set("item", itemId);
    record.set("at", new DateTime());
    record.set("before", before);
    txApp.save(record);
  },
};
