/// <reference path="../pb_data/types.d.ts" />

// 开启 batch（一个动作的“条目 + 操作记录”一次提交）；关掉自助注册（账号只在后台创建）。

const BATCH_MAX_REQUESTS = 50;

migrate(
  (app) => {
    const settings = app.settings();
    settings.batch.enabled = true;
    settings.batch.maxRequests = BATCH_MAX_REQUESTS;
    app.save(settings);

    const users = app.findCollectionByNameOrId("users");
    users.createRule = null;
    app.save(users);
  },
  (app) => {
    const settings = app.settings();
    settings.batch.enabled = false;
    app.save(settings);

    const users = app.findCollectionByNameOrId("users");
    users.createRule = "";
    app.save(users);
  },
);
