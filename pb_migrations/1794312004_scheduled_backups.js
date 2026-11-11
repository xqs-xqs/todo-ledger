/// <reference path="../pb_data/types.d.ts" />

// 开启 PocketBase 自带的定时备份：每天北京时间 4:00，留最近 7 份（PRD：每周再下载一份到自己电脑）。
// PocketBase 的定时任务按 UTC 算，北京时间 4:00 是 UTC 20:00。
// 备份在 pb_data/backups/，后台 Settings → Backups 能看到、下载、恢复。
// 发布前那一份由发布脚本另做（deploy/remote-deploy.sh），不受“留 7 份”影响。

migrate(
  (app) => {
    const settings = app.settings();
    settings.backups.cron = "0 20 * * *";
    settings.backups.cronMaxKeep = 7;
    app.save(settings);
  },
  (app) => {
    const settings = app.settings();
    settings.backups.cron = "";
    app.save(settings);
  },
);
