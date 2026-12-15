import { afterEach, expect, test, vi } from "vitest";

import { writePref } from "./devicePrefs";
import {
  currentAppearance,
  DESIGNS,
  readTheme,
  setAppearance,
  subscribeTheme,
  themeBootScript,
  watchTheme,
} from "./theme";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** <head> 里那段脚本能碰到的东西：本机存储、<html> 的 data-theme、color-scheme 那个 meta */
function fakePage(stored: Record<string, string>) {
  const values = new Map(Object.entries(stored));
  const meta = { content: "light dark" };
  const root = { dataset: {} as Record<string, string> };
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  });
  vi.stubGlobal("document", {
    documentElement: root,
    querySelector: () => ({
      setAttribute: (_name: string, value: string) => {
        meta.content = value;
      },
    }),
  });
  vi.stubGlobal("getComputedStyle", () => ({ backgroundColor: "white" }));
  vi.stubGlobal("matchMedia", () => ({ addEventListener: vi.fn() }));
  return { root, meta, values };
}

/** 要测的正是插进 index.html 的那段文字，只能当脚本跑 */
function runBootScript() {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const script = new Function(themeBootScript()) as () => void;
  script();
}

test.each(DESIGNS)("首屏按记住的 %s 布局显示，不改变日夜模式", (design) => {
  const { root } = fakePage({
    "todo-ledger:theme": "dark",
    "todo-ledger:appearance": design,
  });
  runBootScript();
  expect(root.dataset).toEqual({ theme: "dark", design });
  watchTheme();
  expect(currentAppearance()).toBe(design);
  expect(readTheme()).toBe("dark");
});

test("首次打开、原版和无效偏好都不加新界面属性", () => {
  for (const value of [undefined, "original", "other"]) {
    const { root } = fakePage(value ? { "todo-ledger:appearance": value } : {});
    runBootScript();
    watchTheme();
    expect(root.dataset.design).toBeUndefined();
    expect(currentAppearance()).toBe("original");
  }
});

test("切换立即生效，回到原版清掉属性，日夜模式和草稿不变", () => {
  const { root, values } = fakePage({
    "todo-ledger:theme": "light",
    "todo-ledger:draft": "hello",
  });
  const listener = vi.fn();
  const off = subscribeTheme(listener);
  try {
    setAppearance("ink");
    expect(currentAppearance()).toBe("ink");
    expect(values.get("todo-ledger:appearance")).toBe("ink");
    setAppearance("original");
    expect(root.dataset.design).toBeUndefined();
    expect([...values.values()]).toEqual(["light", "hello", "original"]);
    expect(listener).toHaveBeenCalledTimes(2);
  } finally {
    off();
  }
});

test("存储不可写时，本次打开也能使用新界面", () => {
  fakePage({});
  vi.stubGlobal("localStorage", {
    setItem() {
      throw Error("blocked");
    },
  });
  setAppearance("page");
  expect(currentAppearance()).toBe("page");
});

test("设置页存的深色，打开页面时 <head> 里的脚本就设上", () => {
  const page = fakePage({});
  writePref("theme", "dark");
  runBootScript();
  expect(page.root.dataset.theme).toBe("dark");
  expect(page.meta.content).toBe("dark");
  expect(readTheme()).toBe("dark");
});

test("跟随系统、没存过、存的值不认识：都不设，按系统来", () => {
  for (const stored of ["system", undefined, "sepia"]) {
    const page = fakePage(
      stored === undefined ? {} : { "todo-ledger:theme": stored },
    );
    runBootScript();
    expect(page.root.dataset.theme).toBeUndefined();
    expect(page.meta.content).toBe("light dark");
    expect(readTheme()).toBe("system");
  }
});

test("浏览器不让读本机存储时，脚本不报错", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("blocked");
    },
  });
  expect(runBootScript).not.toThrow();
});
