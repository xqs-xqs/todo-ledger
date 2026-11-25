/// <reference path="../pb_data/types.d.ts" />

// 周期事项（M34）：更新时和 items 一样用版本号做乐观锁。
// 进日程、完成、放弃、取消完成那一期时，同一个 batch 里都会改它（至少版本号 +1），
// 两台设备拿着旧的周期事项去建同一期时，后到的会版本冲突（见 src/domain/recurring.ts）。

onRecordUpdateRequest((e) => {
  require(`${__hooks}/items_checks.js`).inTransaction(e, (checks) => {
    checks.checkVersion(e);
  });
}, "recurring");
