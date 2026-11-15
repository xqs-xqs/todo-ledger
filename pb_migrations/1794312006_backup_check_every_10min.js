/// <reference path="../pb_data/types.d.ts" />

// 定时备份改成每 10 分钟检查一次（L2），一天只真做一次：当天已经有自动备份就跳过（pb_hooks/backups.pb.js）。
// 原来固定在北京时间 4:00（1794312004），可数据在自己电脑上时，电脑经常睡眠或关机，
// PocketBase 的定时任务不会补跑错过的那一次，那天就没有备份。改成开着就隔一阵看看，
// 电脑醒来十分钟内补上当天的。不用整点：电脑只开四十分钟、没跨过整点的那天会漏掉。
// 留几份不变（7 份）；搬到服务器后照样适用。

migrate(
  (app) => {
    const settings = app.settings();
    settings.backups.cron = "*/10 * * * *";
    app.save(settings);
  },
  (app) => {
    const settings = app.settings();
    settings.backups.cron = "0 20 * * *";
    app.save(settings);
  },
);
