import { afterEach, expect, test, vi } from "vitest";

import { readPref, writePref } from "./devicePrefs";

const VIEWS = ["schedule", "pools", "combo"] as const;

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test("存过的值读得回来，键名带应用名前缀", () => {
  const storage = memoryStorage();
  vi.stubGlobal("localStorage", storage);

  writePref("view", "combo");

  expect(readPref("view", VIEWS, "schedule")).toBe("combo");
  expect(storage.getItem("todo-ledger:view")).toBe("combo");
});

test("没存过、存的值不认识，用默认值", () => {
  const storage = memoryStorage();
  vi.stubGlobal("localStorage", storage);
  expect(readPref("view", VIEWS, "schedule")).toBe("schedule");

  storage.setItem("todo-ledger:view", "calendar");
  expect(readPref("view", VIEWS, "schedule")).toBe("schedule");
});

test("浏览器不让读写时不报错：读用默认值，写什么都不做", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  });

  expect(readPref("view", VIEWS, "pools")).toBe("pools");
  expect(() => writePref("view", "combo")).not.toThrow();
});
