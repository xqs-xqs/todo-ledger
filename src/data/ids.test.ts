import { expect, test } from "vitest";

import { newRecordId, unusedId } from "./ids";

test("15 位小写字母和数字，符合 PocketBase 的默认格式", () => {
  for (let i = 0; i < 100; i += 1) {
    expect(newRecordId()).toMatch(/^[a-z0-9]{15}$/);
  }
});

test("每次都不一样", () => {
  const ids = new Set(Array.from({ length: 1000 }, () => newRecordId()));
  expect(ids.size).toBe(1000);
});

test("252 及以上的随机字节丢掉，不让前几个字符出现得更多", () => {
  // 第一轮全是 255（全部丢掉），第二轮是 0、1、2……
  let round = 0;
  const bytes = (count: number) => {
    round += 1;
    return round === 1
      ? new Uint8Array(count).fill(255)
      : Uint8Array.from({ length: count }, (_, i) => i);
  };
  expect(newRecordId(bytes)).toBe("abcdefghijklmno");
});

test("草稿的 id 已经有记录在用了才换新的", () => {
  const existing = [{ id: "aaaaaaaaaaaaaaa" }, { id: "bbbbbbbbbbbbbbb" }];
  const fresh = () => "ccccccccccccccc";
  expect(unusedId("bbbbbbbbbbbbbbb", existing, fresh)).toBe("ccccccccccccccc");
  expect(unusedId("ddddddddddddddd", existing, fresh)).toBe("ddddddddddddddd");
  expect(unusedId("ddddddddddddddd", [], fresh)).toBe("ddddddddddddddd");
});
