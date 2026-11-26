/// <reference path="../pb_data/types.d.ts" />

// v0.3（M24）：待看回答能自己选来源图标，是哪个 AI 的回答。items.platform 加三个值。
// platform 只存自己选的来源；标题前别的图标按链接现算，认出来的平台不存（src/domain/links.ts 的 sourceOf）。
// 原有的六个值留着：表结构里改掉枚举，存着这些值的记录（比如在后台填的）就存不回去了。

const LINK_PLATFORMS = [
  "bilibili",
  "wechat",
  "xiaohongshu",
  "douyin",
  "x",
  "web",
];
const AI_SOURCES = ["chatgpt", "claude", "gemini"];

migrate(
  (app) => {
    const items = app.findCollectionByNameOrId("items");
    items.fields.getByName("platform").values = [
      ...LINK_PLATFORMS,
      ...AI_SOURCES,
    ];
    app.save(items);
  },
  (app) => {
    // 退回前先把选过的 AI 来源清掉，不然这些记录不合枚举
    app
      .db()
      .newQuery(
        "UPDATE items SET platform = '' WHERE platform IN ('chatgpt', 'claude', 'gemini')",
      )
      .execute();
    const items = app.findCollectionByNameOrId("items");
    items.fields.getByName("platform").values = LINK_PLATFORMS;
    app.save(items);
  },
);
