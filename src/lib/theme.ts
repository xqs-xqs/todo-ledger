// 日夜模式：默认跟随系统，也可以在设置页手动定成浅色或深色，每台设备各自记（存在本机）。
// 手动定了时 <html> 带 data-theme：theme.css 按它把 color-scheme 固定住，light-dark() 的变量跟着变；
// Tailwind 的 dark: 也看它（index.css 的 @custom-variant），shadcn/ui 组件里自带的 dark: 类才不会只看系统。
import { PREF_PREFIX, readPref, writePref } from "./devicePrefs";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** 界面主题和日夜模式是两份设备偏好。原版不加属性，沿用原有样式。 */
export const DESIGNS = ["page", "ink", "flick"] as const;
export const APPEARANCES = ["original", ...DESIGNS] as const;
export type Design = (typeof DESIGNS)[number];
export type Appearance = (typeof APPEARANCES)[number];

const APPEARANCE_KEY = "appearance";
const KEY = "theme";
const SYSTEM_DARK = "(prefers-color-scheme: dark)";

export function readTheme(): Theme {
  return readPref(KEY, THEMES, "system");
}

const listeners = new Set<() => void>();

/** 换日夜模式：存下来，马上生效，在听的组件（设置页、提示条）跟着换。 */
export function setTheme(theme: Theme): void {
  writePref(KEY, theme);
  applyTheme(theme);
  listeners.forEach((listener) => listener());
}

// 从已应用的属性读，浏览器不允许写入存储时本次打开仍能切换。
export function currentAppearance(): Appearance {
  const selected = document.documentElement.dataset.design;
  return DESIGNS.find((value) => value === selected) ?? "original";
}
function applyAppearance(value: Appearance) {
  const root = document.documentElement;
  if (value === "original") delete root.dataset.design;
  else root.dataset.design = value;
}
export function setAppearance(value: Appearance) {
  writePref(APPEARANCE_KEY, value);
  applyAppearance(value);
  syncThemeColor();
  listeners.forEach((listener) => listener());
}

/** 界面主题或日夜模式变化时通知，返回取消订阅的函数。 */
export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
  // 样式表还没生效前（刚开始加载）浏览器看这个画底色
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute("content", theme === "system" ? "light dark" : theme);
  syncThemeColor();
}

/**
 * iPhone 状态栏、浏览器标签栏的颜色（theme-color）和页面底色一样。它只认具体的颜色值，不认 CSS 变量，
 * 所以从算好的背景色取，颜色仍然只写在 theme.css 里。
 */
function syncThemeColor(): void {
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.append(meta);
  }
  meta.setAttribute("content", getComputedStyle(document.body).backgroundColor);
}

/** 打开应用时调一次：按存的模式设好；跟随系统时，系统换了日夜，状态栏颜色跟着换。 */
export function watchTheme(): void {
  applyAppearance(readPref(APPEARANCE_KEY, APPEARANCES, "original"));
  applyTheme(readTheme());
  matchMedia(SYSTEM_DARK).addEventListener("change", syncThemeColor);
}

/**
 * 放进 index.html 的 <head>（vite.config.ts 插进去）：页面画出来之前先把手动定的模式设上，
 * 不然手动定了深色、系统是浅色时，每次打开先闪一下浅色。和 applyTheme 做的一样，只是不能用模块。
 */
export function themeBootScript(): string {
  const key = JSON.stringify(PREF_PREFIX + KEY);
  const appearance = JSON.stringify(PREF_PREFIX + APPEARANCE_KEY);
  const designs = JSON.stringify(DESIGNS);
  return `try{var a=localStorage.getItem(${appearance});if(${designs}.includes(a))document.documentElement.dataset.design=a;var t=localStorage.getItem(${key});if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;document.querySelector('meta[name="color-scheme"]').setAttribute("content",t)}}catch(e){}`;
}
