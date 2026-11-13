import { useSyncExternalStore } from "react";

/**
 * 宽屏（电脑）：看板、组合视图只在宽屏上有，窄屏（手机）还是一列。
 * 按窗口宽度判断，不看是不是在外壳里：外壳的窗口默认 960 宽，也算宽屏。
 */
const WIDE_SCREEN = "(min-width: 768px)";

export function useWideScreen(): boolean {
  return useSyncExternalStore(subscribe, isWide, () => false);
}

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(WIDE_SCREEN);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function isWide(): boolean {
  return window.matchMedia(WIDE_SCREEN).matches;
}
