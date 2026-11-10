/// <reference path="../pb_data/types.d.ts" />

// 建 5 张表。枚举值（池子、状态、平台、动作）以这里为准。
// 表结构只限制类型和枚举；业务规则在 src/domain/。

const LOGGED_IN = '@request.auth.id != ""';
const DATE_TEXT = "^\\d{4}-\\d{2}-\\d{2}$";

const POOLS = [
  "unscheduled", // 待安排
  "question", // 疑问
  "ponder", // 待思考
  "ask_ai", // 待问 AI
  "answer", // 待看回答
  "video", // 待看视频
  "article", // 待看文章
  "want", // 想做
  "buy", // 待买
  "idea", // 灵感
];

const STATES = [
  "pooled", // 池中
  "scheduled", // 已排期
  "done", // 已完成
  "abandoned", // 已放弃
  "split", // 已拆分
  "archived", // 已归档（v0.2，仅灵感）
];

const PLATFORMS = ["bilibili", "wechat", "xiaohongshu", "douyin", "x", "web"];

const ACTIONS = [
  "create", // 新建
  "schedule", // 排期
  "adjust", // 调整计划
  "complete", // 完成
  "uncomplete", // 取消完成
  "defer", // 顺延
  "reschedule", // 改期
  "split", // 拆分
  "return", // 放回
  "abandon", // 放弃
  "move_pool", // 移池
  "renew", // 续期（v0.2）
  "archive", // 归档（v0.2）
];

const text = (name) => ({ name, type: "text" });
const dateText = (name, required = false) => ({
  name,
  type: "text",
  pattern: DATE_TEXT,
  required,
});
const count = (name) => ({ name, type: "number", onlyInt: true, min: 0 });
const select = (name, values, required = false) => ({
  name,
  type: "select",
  values,
  maxSelect: 1,
  required,
});
const relation = (name, collectionId, required = false) => ({
  name,
  type: "relation",
  collectionId,
  maxSelect: 1,
  required,
});
const timestamps = [
  { name: "created", type: "autodate", onCreate: true },
  { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
];

// 指向本表的字段要等表建好才有 id，建完再插到指定字段前面
const addBefore = (collection, before, field) => {
  const position = collection.fields.fieldNames().indexOf(before);
  collection.fields.addAt(position, new RelationField(field));
};

migrate(
  (app) => {
    const items = new Collection({
      type: "base",
      name: "items",
      listRule: LOGGED_IN,
      viewRule: LOGGED_IN,
      createRule: LOGGED_IN,
      updateRule: LOGGED_IN,
      deleteRule: null,
      fields: [
        select("pool", POOLS, true),
        select("state", STATES, true),
        text("title"),
        text("note"),
        { name: "url", type: "url" },
        select("platform", PLATFORMS),
        { name: "cover", type: "url" },
        count("duration"), // 秒
        { name: "pooled_at", type: "date" },
        count("renew_count"),
        dateText("planned_date"),
        dateText("original_date"),
        count("reschedule_count"),
        count("return_count"),
        count("defer_streak"),
        { name: "rank", type: "number" },
        count("version"),
        ...timestamps,
      ],
    });
    app.save(items);
    addBefore(items, "version", relation("parent", items.id));
    app.save(items);

    const recurring = new Collection({
      type: "base",
      name: "recurring",
      listRule: LOGGED_IN,
      viewRule: LOGGED_IN,
      createRule: LOGGED_IN,
      updateRule: LOGGED_IN,
      deleteRule: null,
      fields: [
        { name: "name", type: "text", required: true },
        { name: "rule", type: "json" },
        dateText("next_due"),
        { name: "remind_days", type: "json" },
        text("note"),
        ...timestamps,
      ],
    });
    app.save(recurring);

    const tags = new Collection({
      type: "base",
      name: "tags",
      listRule: LOGGED_IN,
      viewRule: LOGGED_IN,
      createRule: LOGGED_IN,
      updateRule: LOGGED_IN,
      deleteRule: null,
      fields: [{ name: "name", type: "text", required: true }, ...timestamps],
      indexes: ["CREATE UNIQUE INDEX idx_tags_name ON tags (name)"],
    });
    app.save(tags);
    addBefore(tags, "created", relation("merged_into", tags.id)); // v0.2 标签合并
    app.save(tags);

    // 操作记录只能新增，不能改也不能删
    const events = new Collection({
      type: "base",
      name: "events",
      listRule: LOGGED_IN,
      viewRule: LOGGED_IN,
      createRule: LOGGED_IN,
      updateRule: null,
      deleteRule: null,
      fields: [
        relation("item", items.id, true),
        select("action", ACTIONS, true),
        { name: "at", type: "date", required: true }, // 发生时间，由设备提供
        dateText("logical_date", true),
        dateText("from_date"),
        dateText("to_date"),
        relation("tag", tags.id),
        ...timestamps,
      ],
    });
    app.save(events);

    // 设置项由迁移写入，接口上只能改值，不能增删
    const settings = new Collection({
      type: "base",
      name: "settings",
      listRule: LOGGED_IN,
      viewRule: LOGGED_IN,
      createRule: null,
      updateRule: LOGGED_IN,
      deleteRule: null,
      fields: [
        { name: "key", type: "text", required: true },
        { name: "value", type: "json" },
        ...timestamps,
      ],
      indexes: ["CREATE UNIQUE INDEX idx_settings_key ON settings (key)"],
    });
    app.save(settings);
  },
  (app) => {
    for (const name of ["settings", "events", "tags", "recurring", "items"]) {
      app.delete(app.findCollectionByNameOrId(name));
    }
  },
);
