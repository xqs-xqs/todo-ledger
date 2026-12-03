/// <reference path="../pb_data/types.d.ts" />

// 拒绝时按 PocketBase 字段错误的格式返回：data.<字段>.code 是给应用认的标识。
const fieldError = (status, field, code, message) =>
  new ApiError(status, message, {
    [field]: new ValidationError(code, message),
  });

const MS_PER_DAY = 86400000;

/** "YYYY-MM-DD" 往前推几天 */
function daysBefore(date, days) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) - days * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);
}

/**
 * 池子里设了截止日期的条目到了截止前“提前几天”自动进日程（v0.3 M48，src/domain/due.ts 的 enterByDeadline）：
 * 从池中变成已排期，计划日期、原定日期、截止日期是同一天，截止日期没在这次改，
 * 而且按服务器的“今天”已经到了截止前提前几天。手动“安排到”截止那天、但还没到提前几天的，照样数名额；
 * 到了提前几天的，设备本来也会自动把它排进去，手动排和自动排是同一件事。
 * “今天”按服务器的本机时间和日界线算（发布脚本把时区设成 Asia/Shanghai），和周期事项的邮件提醒用同一个。
 */
function isDeadlineEntry(app, record) {
  const original = record.original();
  const due = record.getString("due_date");
  if (
    original.getString("state") !== "pooled" ||
    due === "" ||
    original.getString("due_date") !== due ||
    record.getString("planned_date") !== due ||
    record.getString("original_date") !== due
  ) {
    return false;
  }
  const setting = (key) =>
    JSON.parse(
      app.findFirstRecordByData("settings", "key", key).getString("value"),
    );
  const today = require(`${__hooks}/recurring_mail.js`).logicalDate(
    new Date(),
    setting("day_boundary"),
  );
  return daysBefore(due, setting("due_lead_days")) <= today;
}

module.exports = {
  /**
   * 把“检查 + 写入”放进一个事务：PocketBase 的写事务一次只跑一个，
   * 所以两个同时到的请求会排队，后一个检查时看到的是前一个写完的结果。
   * batch 本来就在事务里，这里会直接沿用它。
   * check 可以返回一个函数，在写入之后、同一个事务里调用（v0.4 记编辑历史）。
   */
  inTransaction(e, check) {
    const app = e.app;
    app.runInTransaction((txApp) => {
      e.app = txApp;
      try {
        const afterSave = check(module.exports);
        e.next();
        if (afterSave) afterSave(txApp);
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

  /** 新建时带的 id 在库里已经有了（重试）。没带 id 的由 PocketBase 生成，不会重复。 */
  alreadyExists(e) {
    const id = e.record.id;
    if (!id) return false;
    try {
      e.app.findRecordById(e.record.collection().name, id);
      return true;
    } catch {
      return false;
    }
  },

  /**
   * 每日上限：只算计划日期正好是那天、状态是已排期的条目。
   * 只在“新排进这一天”时检查（新建，或计划日期变了）；取消完成不改日期，所以不拦。
   * 自动进日程的不拦、但计入数量（PRD）：周期事项到了提醒日新建的那一期（M36；提前安排的要数，v0.5 1.7），
   * 池子里的条目到了截止前提前几天（v0.3 M48，见 isDeadlineEntry）。
   * 数法和 src/domain/schedule.ts 的 countOnDay 一致，由集成测试对照。
   */
  checkDailyLimit(e) {
    const record = e.record;
    const date = record.getString("planned_date");
    if (record.getString("state") !== "scheduled" || date === "") return;
    // 周期事项到了提醒日自动进日程（M36）：不拦，但计入那天的数量（PRD）。
    // 自动进的计划日期就是到期日（原定日期）；早于到期日的是提前安排（v0.5 1.7），和“安排到”一样要数名额
    if (
      record.isNew() &&
      record.getString("recurring") !== "" &&
      date === record.getString("original_date")
    ) {
      return;
    }
    if (
      !record.isNew() &&
      record.original().getString("planned_date") === date
    ) {
      return;
    }
    if (!record.isNew() && isDeadlineEntry(e.app, record)) return;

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
   * 同一个周期事项同时只有一期在日程里（v0.2，M36）：一条带 recurring 的条目要变成已排期时
   * （新建、取消完成），那个周期事项已经有一条还没处理的就拒绝。
   * 两台设备同时建同一期另有周期事项的版本号防着（见 src/domain/recurring.ts），这里兜住取消完成。
   */
  checkOneActivePeriod(e) {
    const record = e.record;
    const recurring = record.getString("recurring");
    if (recurring === "" || record.getString("state") !== "scheduled") return;
    if (!record.isNew()) {
      const original = record.original();
      if (
        original.getString("state") === "scheduled" &&
        original.getString("recurring") === recurring
      ) {
        return;
      }
    }
    const count = e.app.countRecords(
      "items",
      $dbx.exp(
        "state = 'scheduled' AND recurring = {:recurring} AND id != {:id}",
        { recurring, id: record.id },
      ),
    );
    if (count > 0) {
      throw fieldError(
        400,
        "recurring",
        "recurring_active",
        "This recurring item already has a period in the schedule.",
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
