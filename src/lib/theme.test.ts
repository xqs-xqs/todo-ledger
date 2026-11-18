import { afterEach, expect, test, vi } from "vitest";

import { writePref } from "./devicePrefs";
import { readTheme, themeBootScript } from "./theme";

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
  return { root, meta, values };
}

/** 要测的正是插进 index.html 的那段文字，只能当脚本跑 */
function runBootScript() {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const script = new Function(themeBootScript()) as () => void;
  script();
}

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
