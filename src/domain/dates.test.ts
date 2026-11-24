import { describe, expect, test } from "vitest";

import {
  addDays,
  diffDays,
  isValidDate,
  logicalDate,
  parseTimeOfDay,
  parseTimestamp,
  weekday,
} from "./dates";

/** 按本机时间构造时间点（月份从 1 起），所以结果和测试机的时区无关。 */
const at = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute = 0,
) => new Date(year, month - 1, day, hour, minute);

describe("logicalDate：某个时间点算哪一天", () => {
  test("日界线 04:00：03:59 还算前一天，04:00 起算当天", () => {
    expect(logicalDate(at(2026, 11, 10, 3, 59), "04:00")).toBe("2026-11-09");
    expect(logicalDate(at(2026, 11, 10, 4, 0), "04:00")).toBe("2026-11-10");
  });

  test("白天、深夜、刚过零点", () => {
    expect(logicalDate(at(2026, 11, 10, 12), "04:00")).toBe("2026-11-10");
    expect(logicalDate(at(2026, 11, 10, 23, 59), "04:00")).toBe("2026-11-10");
    expect(logicalDate(at(2026, 11, 11, 0, 0), "04:00")).toBe("2026-11-10");
  });

  test("凌晨跨月、跨年、遇到闰日", () => {
    expect(logicalDate(at(2026, 11, 1, 2), "04:00")).toBe("2026-10-31");
    expect(logicalDate(at(2027, 1, 1, 2), "04:00")).toBe("2026-12-31");
    expect(logicalDate(at(2028, 3, 1, 2), "04:00")).toBe("2028-02-29");
  });

  test("日界线从设置来：改成 00:00 就是自然日，改成 05:30 按 05:30 分", () => {
    expect(logicalDate(at(2026, 11, 10, 0, 0), "00:00")).toBe("2026-11-10");
    expect(logicalDate(at(2026, 11, 10, 5, 29), "05:30")).toBe("2026-11-09");
    expect(logicalDate(at(2026, 11, 10, 5, 30), "05:30")).toBe("2026-11-10");
  });

  test("日界线格式不对就抛错", () => {
    expect(() => logicalDate(at(2026, 11, 10, 12), "4点")).toThrow();
  });
});

describe("parseTimeOfDay", () => {
  test("换成当天的第几分钟", () => {
    expect(parseTimeOfDay("00:00")).toBe(0);
    expect(parseTimeOfDay("04:00")).toBe(240);
    expect(parseTimeOfDay("22:30")).toBe(1350);
    expect(parseTimeOfDay("23:59")).toBe(1439);
  });

  test.each(["24:00", "12:60", "4:00", "04:00:00", ""])(
    "%j 不合法，抛错",
    (time) => {
      expect(() => parseTimeOfDay(time)).toThrow();
    },
  );
});

describe("isValidDate", () => {
  test("真实存在的日子", () => {
    expect(isValidDate("2026-11-10")).toBe(true);
    expect(isValidDate("2028-02-29")).toBe(true);
  });

  test.each([
    "2026-02-29", // 不是闰年
    "2026-02-30",
    "2026-13-01",
    "2026-11-31",
    "2026-00-10",
    "2026-1-5",
    "2026/11/10",
    "",
  ])("%j 不合法", (date) => {
    expect(isValidDate(date)).toBe(false);
  });
});

describe("addDays", () => {
  test("加 0 天不变，加 1 天是明天", () => {
    expect(addDays("2026-11-10", 0)).toBe("2026-11-10");
    expect(addDays("2026-11-10", 1)).toBe("2026-11-11");
  });

  test("跨月、跨年、闰年", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });

  test("负数往前推", () => {
    expect(addDays("2026-11-01", -1)).toBe("2026-10-31");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });

  test("日期不合法就抛错", () => {
    expect(() => addDays("2026-02-30", 1)).toThrow();
    expect(() => addDays("", 1)).toThrow();
  });
});

describe("diffDays", () => {
  test("同一天是 0，往后是正数，往前是负数", () => {
    expect(diffDays("2026-11-10", "2026-11-10")).toBe(0);
    expect(diffDays("2026-11-03", "2026-11-09")).toBe(6);
    expect(diffDays("2026-11-09", "2026-11-03")).toBe(-6);
  });

  test("跨月、跨年", () => {
    expect(diffDays("2026-10-31", "2026-11-01")).toBe(1);
    expect(diffDays("2026-01-01", "2027-01-01")).toBe(365);
    expect(diffDays("2028-01-01", "2029-01-01")).toBe(366);
  });

  test("和 addDays 互逆", () => {
    for (const days of [-400, -1, 0, 1, 59, 400]) {
      expect(diffDays("2026-11-10", addDays("2026-11-10", days))).toBe(days);
    }
  });

  test("日期不合法就抛错", () => {
    expect(() => diffDays("2026-11-10", "明天")).toThrow();
  });
});

describe("weekday", () => {
  test("0 是星期日，6 是星期六", () => {
    expect(weekday("2026-11-08")).toBe(0);
    expect(weekday("2026-11-10")).toBe(2);
    expect(weekday("2026-11-14")).toBe(6);
  });

  test("1970 年以前也对", () => {
    expect(weekday("1969-12-31")).toBe(3);
  });

  test("日期不合法就抛错", () => {
    expect(() => weekday("2026-13-01")).toThrow();
  });
});

describe("parseTimestamp", () => {
  test("服务器返回的带空格、本机生成的带 T，读出来是同一个时间点", () => {
    const fromServer = parseTimestamp("2026-11-01 09:00:00.000Z");
    const local = parseTimestamp("2026-11-01T09:00:00.000Z");
    expect(fromServer.getTime()).toBe(local.getTime());
    expect(fromServer.toISOString()).toBe("2026-11-01T09:00:00.000Z");
  });

  test.each(["", "昨天", "2026-11-01 25:00:00Z"])(
    "%j 读不出来就抛错",
    (text) => {
      expect(() => parseTimestamp(text)).toThrow("不是合法的时间点");
    },
  );
});
