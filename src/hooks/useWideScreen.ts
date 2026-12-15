import { useCallback, useSyncExternalStore } from "react";

/**
 * 原版在宽屏才显示看板和组合；新主题还会按可用宽度把整板排成多行。
 * 按窗口宽度判断，不看是不是在外壳里：外壳的窗口默认 960 宽，也算宽屏。
 */
export function useWideScreen(minimum = 768): boolean {
  const media = `(min-width: ${minimum}px)`;
  const subscribe = useCallback(
    (onChange: () => void) => {
      const query = window.matchMedia(media);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    [media],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(media).matches,
    () => false,
  );
}
