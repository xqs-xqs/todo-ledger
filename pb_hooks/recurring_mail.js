// 周期事项的邮件提醒（recurring_mail.pb.js）的判断和发信。普通 .js 文件，由处理函数 require。
// “今天”按服务器的本机时间和日界线算（发布脚本把服务器的时区设成 Asia/Shanghai）。
// 哪些算“今天是提醒日”和 src/domain/recurring.ts 的 isRemindDay 一致，由集成测试对照；
// 到没到检查时间和 src/domain/reminder.ts 的 dueReminderCheck 一样，按“从日界线起过了多久”比，
// 所以 09:00 的检查到了凌晨 1 点（还是同一个逻辑日）也算过了。

const KIND = "recurring";
/** 发信失败后多久再试（SMTP 配错时不要每分钟都报一次） */
const RETRY_AFTER_MS = 30 * 60 * 1000;
const FAILED_AT = "recurring_mail_failed_at";
const MS_PER_DAY = 86400000;

function settingValue(app, key) {
  return JSON.parse(
    app.findFirstRecordByData("settings", "key", key).getString("value"),
  );
}

function minutesOf(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/** 某个时间点算哪一天：按本机时间看，早于日界线算前一天（和 src/domain/dates.ts 的 logicalDate 一样）。 */
function logicalDate(now, dayBoundary) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const shift = minutes < minutesOf(dayBoundary) ? MS_PER_DAY : 0;
  const day = new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - shift,
  );
  return day.toISOString().slice(0, 10);
}

/** 过了今天的检查时间没有：按“从日界线起过了多久”比。 */
function pastCheckTime(now, dayBoundary, time) {
  const boundary = minutesOf(dayBoundary);
  const since = (minutes) => (minutes - boundary + 1440) % 1440;
  return (
    since(now.getHours() * 60 + now.getMinutes()) >= since(minutesOf(time))
  );
}

function dayNumber(date) {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

/** 今天是提醒日的周期事项：没停用，到期日减今天正好是提前天数里的一个。按到期日从近到远。 */
function remindToday(app, today) {
  return app
    .findAllRecords("recurring")
    .filter((record) => !record.getBool("stopped"))
    .map((record) => {
      const nextDue = record.getString("next_due");
      return {
        name: record.getString("name"),
        note: record.getString("note"),
        nextDue,
        days: dayNumber(nextDue) - dayNumber(today),
        remindDays: JSON.parse(record.getString("remind_days") || "[]"),
      };
    })
    .filter((entry) => entry.remindDays.indexOf(entry.days) !== -1)
    .sort((a, b) =>
      a.nextDue < b.nextDue ? -1 : a.nextDue > b.nextDue ? 1 : 0,
    );
}

function countdown(days) {
  return days === 0 ? "今天到期" : `还有 ${days} 天到期`;
}

function shortDate(date) {
  const [, month, day] = date.split("-").map(Number);
  return `${month}/${day}`;
}

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 邮件的标题和正文（纯文本、HTML 各一份）。 */
function compose(entries) {
  const first = entries[0];
  const subject =
    entries.length === 1
      ? `周期事项提醒：${first.name}${countdown(first.days)}`
      : `周期事项提醒：${entries.length} 条快到期了`;
  const lines = entries.map(
    (entry) =>
      `${entry.name} · ${countdown(entry.days)}（${shortDate(entry.nextDue)}）`,
  );
  const domain = $os.getenv("APP_DOMAIN");
  const link = domain ? `https://${domain}` : "";
  const textLines = [];
  entries.forEach((entry, index) => {
    textLines.push(lines[index]);
    if (entry.note) textLines.push(`  ${entry.note}`);
  });
  if (link) textLines.push("", `打开 todo-ledger：${link}`);
  const text = textLines.join("\n");
  const html = ["<ul>"]
    .concat(
      entries.map(
        (entry, index) =>
          `<li>${escapeHtml(lines[index])}${
            entry.note
              ? `<br><span style="color:#666">${escapeHtml(entry.note).replace(/\n/g, "<br>")}</span>`
              : ""
          }</li>`,
      ),
    )
    .concat([
      "</ul>",
      link ? `<p><a href="${link}">打开 todo-ledger</a></p>` : "",
    ])
    .join("");
  return { subject, text, html };
}

function alreadyDone(app, today, time) {
  try {
    app.findFirstRecordByFilter(
      "mail_log",
      "kind = {:kind} && day = {:day} && time = {:time}",
      { kind: KIND, day: today, time },
    );
    return true;
  } catch {
    return false;
  }
}

function writeLog(app, today, time, count) {
  const record = new Record(app.findCollectionByNameOrId("mail_log"));
  record.set("kind", KIND);
  record.set("day", today);
  record.set("time", time);
  record.set("count", count);
  app.save(record);
}

/**
 * 每分钟一次：没配发信、开关关着、没填收件地址的什么都不做；
 * 到了检查时间、今天这个检查时间还没做过，就把今天是提醒日的发出去，记一笔。没有要提醒的也记一笔（不发）。
 * 发信失败只记日志（后台 Logs），30 分钟后再试。
 */
function run(app, now) {
  if (!app.settings().smtp.enabled) return;
  if (settingValue(app, "recurring_email_enabled") !== true) return;
  const to = String(settingValue(app, "recurring_email_to") || "").trim();
  if (to === "") return;
  const time = settingValue(app, "recurring_email_time");
  const dayBoundary = settingValue(app, "day_boundary");
  if (!pastCheckTime(now, dayBoundary, time)) return;
  const today = logicalDate(now, dayBoundary);
  if (alreadyDone(app, today, time)) return;
  const failedAt = app.store().get(FAILED_AT);
  if (failedAt && now.getTime() - failedAt < RETRY_AFTER_MS) return;

  const entries = remindToday(app, today);
  if (entries.length > 0) {
    const { subject, text, html } = compose(entries);
    const meta = app.settings().meta;
    try {
      app.newMailClient().send(
        new MailerMessage({
          from: { address: meta.senderAddress, name: meta.senderName },
          to: [{ address: to }],
          subject,
          text,
          html,
        }),
      );
    } catch (error) {
      app.store().set(FAILED_AT, now.getTime());
      app.logger().error("周期事项提醒邮件没发出去", "error", String(error));
      return;
    }
  }
  app.store().remove(FAILED_AT);
  writeLog(app, today, time, entries.length);
}

module.exports = { run, remindToday, logicalDate, pastCheckTime };
