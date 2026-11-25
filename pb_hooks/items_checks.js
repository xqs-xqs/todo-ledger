/// <reference path="../pb_data/types.d.ts" />

// 拒绝时按 PocketBase 字段错误的格式返回：data.<字段>.code 是给应用认的标识。
const fieldError = (status, field, code, message) =>
  new ApiError(status, message, {
    [field]: new ValidationError(code, message),
  });

module.exports = {
  /**
   * 把“检查 + 写入”放进一个事务：PocketBase 的写事务一次只跑一个，
   * 所以两个同时到的请求会排队，后一个检查时看到的是前一个写完的结果。
   * batch 本来就在事务里，这里会直接沿用它。
   */
  inTransaction(e, check) {
    const app = e.app;
    app.runInTransaction((txApp) => {
      e.app = txApp;
      try {
        check(module.exports);
        e.next();
      } finally {
        e.app = app;
      }
    });
  },

  /**
   * 乐观锁：请求必须带上读到的 version，和库里一致才放行，放行后 +1。
   * items 和 recurring（M34）都用它。
   */
  checkVersion(e) {
    // 重新从库里读，不用请求开始时读到的那份
    const stored = e.app
      .findRecordById(e.record.collection().name, e.record.id)
      .getInt("version");
    if (e.requestInfo().body.version === undefined) {
      throw fieldError(
        400,
        "version",
        "version_required",
        "Updating a record requires the version it was read at.",
      );
    }
    if (e.record.getInt("version") !== stored) {
      throw fieldError(
        409,
        "version",
        "version_conflict",
        "The record was changed elsewhere.",
      );
    }
    e.record.set("version", stored + 1);
  },

  /**
   * 每日上限：只算计划日期正好是那天、状态是已排期的条目。
   * 只在“新排进这一天”时检查（新建，或计划日期变了）；取消完成不改日期，所以不拦。
   * 数法和 src/domain/schedule.ts 的 countOnDay 一致，由集成测试对照。
   */
  checkDailyLimit(e) {
    const record = e.record;
    const date = record.getString("planned_date");
    if (record.getString("state") !== "scheduled" || date === "") return;
    if (
      !record.isNew() &&
      record.original().getString("planned_date") === date
    ) {
      return;
    }

    const setting = e.app.findFirstRecordByData(
      "settings",
      "key",
      "daily_limit",
    );
    const limit = Number(setting.getString("value"));
    const count = e.app.countRecords(
      "items",
      $dbx.exp(
        "state = 'scheduled' AND planned_date = {:date} AND id != {:id}",
        { date, id: record.id },
      ),
    );
    if (count >= limit) {
      throw fieldError(
        400,
        "planned_date",
        "day_full",
        "That day has reached the daily limit.",
      );
    }
  },

  /**
   * 名额上限：只算还在池子里的条目（状态是池中）。
   * 只在“新进入这个池子”时检查：新建、换池、从日程放回。取消完成（已完成回到同一个池子）是纠错，不拦；
   * 改文字不动池子和状态，也不拦。调低上限后已经超出的不动，但回到上限以下之前进不来。
   * 数法和 src/domain/pools.ts 的 countInPool 一致，由集成测试对照。
   */
  checkPoolLimit(e) {
    const record = e.record;
    if (record.getString("state") !== "pooled") return;
    const pool = record.getString("pool");
    if (!record.isNew()) {
      const original = record.original();
      const was = original.getString("state");
      const stayed = original.getString("pool") === pool;
      if (stayed && (was === "pooled" || was === "done")) return;
    }

    const setting = e.app.findFirstRecordByData(
      "settings",
      "key",
      "pool_limits",
    );
    const limit = JSON.parse(setting.getString("value"))[pool];
    if (typeof limit !== "number") return;
    const count = e.app.countRecords(
      "items",
      $dbx.exp("state = 'pooled' AND pool = {:pool} AND id != {:id}", {
        pool,
        id: record.id,
      }),
    );
    if (count >= limit) {
      throw fieldError(400, "pool", "pool_full", "That pool is full.");
    }
  },
};
