/// <reference path="../pb_data/types.d.ts" />

// 条目写入时，服务器再把三道关：版本号乐观锁、每日上限、池子的名额上限。
// 只管经接口来的请求，应用和后台都算；batch 里的每一步也会经过这里。
// 每个处理函数单独运行，看不到文件里别的变量，共用的检查放在 items_checks.js 里用 require 取。

onRecordCreateRequest((e) => {
  require(`${__hooks}/items_checks.js`).inTransaction(e, (checks) => {
    checks.checkDailyLimit(e);
    checks.checkPoolLimit(e);
  });
}, "items");

onRecordUpdateRequest((e) => {
  require(`${__hooks}/items_checks.js`).inTransaction(e, (checks) => {
    checks.checkVersion(e);
    checks.checkDailyLimit(e);
    checks.checkPoolLimit(e);
  });
}, "items");
