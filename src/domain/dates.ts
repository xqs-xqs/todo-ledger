// 日期一律是 "YYYY-MM-DD" 文本。加减用 UTC 算，不受本机时区和夏令时影响；
// 只有 logicalDate 读本机时间。格式不对的输入说明数据坏了，直接抛错。

/** "YYYY-MM-DD" */
export type DateString = string;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MS_PER_DAY = 86_400_000;

/** 从 1970-01-01 起的第几天；不是真实存在的日子返回 null。 */
function dayNumber(date: string): number | null {
  const match = DATE_PATTERN.exec(date);
  if (!match) return null;
  const [year, month, day] = [match[1], match[2], match[3]].map(Number) as [
    number,
    number,
    number,
  ];
  const time = Date.UTC(year, month - 1, day);
  // 2026-02-30 会被进位成 3 月 2 日，转回文本对不上就是不存在的日子
  return toDateString(time) === date ? time / MS_PER_DAY : null;
}

function toDateString(utcTime: number): DateString {
  return new Date(utcTime).toISOString().slice(0, 10);
}

function mustDayNumber(date: string): number {
  const number = dayNumber(date);
  if (number === null) throw new Error(`不是合法的日期：${date}`);
  return number;
}

/** 格式是 YYYY-MM-DD，并且是真实存在的日子。 */
export function isValidDate(date: string): boolean {
  return dayNumber(date) !== null;
}

/** 日期加减，days 可以是负数。 */
export function addDays(date: DateString, days: number): DateString {
  return toDateString((mustDayNumber(date) + days) * MS_PER_DAY);
}

/** 从 from 到 to 隔几天：to 更晚是正数，更早是负数。 */
export function diffDays(from: DateString, to: DateString): number {
  return mustDayNumber(to) - mustDayNumber(from);
}

/** 星期几：0 是星期日，6 是星期六。 */
export function weekday(date: DateString): number {
  // 1970-01-01 是星期四
  return (((mustDayNumber(date) + 4) % 7) + 7) % 7;
}

/** 把 "HH:MM" 换成当天的第几分钟，比如 "04:00" 是 240。 */
export function parseTimeOfDay(time: string): number {
  const match = TIME_PATTERN.exec(time);
  if (!match) throw new Error(`不是合法的时间：${time}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * 某个时间点算哪一天：按本机时间看，早于日界线算前一天。
 * “今天”和操作记录的所属日期都用它，now 由调用方传入。
 */
export function logicalDate(now: Date, dayBoundary: string): DateString {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const calendarDay = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  const shift = minutes < parseTimeOfDay(dayBoundary) ? MS_PER_DAY : 0;
  return toDateString(calendarDay - shift);
}

/**
 * 读存着的时间点（比如入池时间）。服务器返回的中间是空格（"2026-11-01 09:00:00.000Z"），
 * 本机生成的是 T；iPhone 的 Safari 不认带空格的写法，统一换成 T 再读。读不出来说明数据坏了，抛错。
 */
export function parseTimestamp(text: string): Date {
  const time = new Date(text.replace(" ", "T"));
  if (Number.isNaN(time.getTime()))
    throw new Error(`不是合法的时间点：${text}`);
  return time;
}
