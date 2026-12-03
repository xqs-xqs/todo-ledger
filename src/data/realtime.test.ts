import { expect, test } from "vitest";

import {
  RECONNECT_REFETCH_AFTER_MS,
  REFETCH_ON_CHANGE,
  shouldRefetchOnReconnect,
} from "./realtime";

test("断开超过几秒再连上：整页重取，补上断开期间漏掉的", () => {
  expect(shouldRefetchOnReconnect(0, RECONNECT_REFETCH_AFTER_MS)).toBe(true);
  expect(shouldRefetchOnReconnect(0, 60 * 60_000)).toBe(true);
});

test("服务器关掉空闲连接、SDK 马上重连：不重取，不然开着不动也隔几分钟取一次", () => {
  expect(shouldRefetchOnReconnect(0, 800)).toBe(false);
  expect(shouldRefetchOnReconnect(0, RECONNECT_REFETCH_AFTER_MS - 1)).toBe(
    false,
  );
});

test("没断开过（第一次连上）：不重取，数据刚取过", () => {
  expect(shouldRefetchOnReconnect(null, 10 * 60_000)).toBe(false);
});

test("条目变了：日程、池子、搜索和标签的使用次数都重新取；设置、周期事项变了只取它自己", () => {
  expect(REFETCH_ON_CHANGE.items).toEqual([
    ["items"],
    ["tags"],
    ["tag-uses"],
    ["events"],
  ]);
  expect(REFETCH_ON_CHANGE.settings).toEqual([["settings"]]);
  expect(REFETCH_ON_CHANGE.recurring).toEqual([["recurring"]]);
  expect(REFETCH_ON_CHANGE.tags).toEqual([["tags"], ["tag-uses"], ["events"]]);
  // 别处改了说明（v0.5 2.3）：只改了操作记录
  expect(REFETCH_ON_CHANGE.events).toEqual([["events"]]);
});
