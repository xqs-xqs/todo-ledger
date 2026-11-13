import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { readScroll, SCROLL_MEMORY_LIMIT, writeScroll } from "./scrollMemory";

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

test("记下的位置读得回来，没记过的是 undefined", () => {
  writeScroll("board:pools", { left: 640, top: 0 });

  expect(readScroll("board:pools")).toEqual({ left: 640, top: 0 });
  expect(readScroll("today")).toBeUndefined();
});

test("只留最近写过的那些：最早写的先删，重新写过的算新的", () => {
  writeScroll("first", { left: 0, top: 1 });
  writeScroll("second", { left: 0, top: 2 });
  for (let index = 0; index < SCROLL_MEMORY_LIMIT - 2; index += 1) {
    writeScroll(`day:${index}`, { left: 0, top: 0 });
  }
  writeScroll("first", { left: 0, top: 10 });

  writeScroll("one-more", { left: 0, top: 0 });

  expect(readScroll("first")).toEqual({ left: 0, top: 10 });
  expect(readScroll("second")).toBeUndefined();
  expect(readScroll("one-more")).toEqual({ left: 0, top: 0 });
});

test("存的东西坏了：当没记过", () => {
  localStorage.setItem("todo-ledger:scroll", "{not json");
  expect(readScroll("today")).toBeUndefined();

  localStorage.setItem("todo-ledger:scroll", JSON.stringify({ today: 3 }));
  expect(readScroll("today")).toBeUndefined();
});
