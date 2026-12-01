import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { EXPANDED_LIMIT, readExpanded, writeExpanded } from "./expanded";

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("展开的记下来，收起的拿掉", () => {
  writeExpanded("a", true);
  writeExpanded("b", true);
  writeExpanded("a", false);

  expect(readExpanded()).toEqual(["b"]);
});

test("同一条展开两次只记一次", () => {
  writeExpanded("a", true);
  writeExpanded("a", true);

  expect(readExpanded()).toEqual(["a"]);
});

test("只留最近展开的那些：最早展开的先删，重新展开的算新的", () => {
  writeExpanded("first", true);
  writeExpanded("second", true);
  for (let index = 0; index < EXPANDED_LIMIT - 2; index += 1) {
    writeExpanded(`item${index}`, true);
  }
  writeExpanded("first", true);
  writeExpanded("one-more", true);

  const ids = readExpanded();
  expect(ids).toHaveLength(EXPANDED_LIMIT);
  expect(ids).toContain("first");
  expect(ids).not.toContain("second");
});

test("没存过、存的不认识、读不了时都当作一条都没展开", () => {
  expect(readExpanded()).toEqual([]);

  localStorage.setItem("todo-ledger:expanded", '{"a":1}');
  expect(readExpanded()).toEqual([]);

  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("无痕模式");
    },
  });
  expect(readExpanded()).toEqual([]);
});
