/// <reference path="../pb_data/types.d.ts" />

// 备份（L2）。定时备份每 10 分钟触发一次（迁移 1794312006），这里让它一天只真做一次：
// 当天（按这台机器的时区）已经有自动备份就跳过。
// 每次备份完（定时的、后台手动点的都算），设了备份文件夹就拷一份过去，见 backups.js。
// 处理函数单独运行，看不到文件里别的变量，所以逻辑放在 backups.js 里用 require 取。

onBackupCreate((e) => {
  const backups = require(`${__hooks}/backups.js`);
  if (backups.alreadyBackedUpToday(e.app, e.name)) return;
  e.next();
  backups.copyToBackupDir(e.app, e.name);
});
