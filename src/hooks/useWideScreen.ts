import { useCallback, useSyncExternalStore } from "react";

export function useWideScreen(minimum = 768): boolean {
  return useMedia(`(min-width: ${minimum}px)`);
}

/** 手机横过来仍然用点按排期。带鼠标的窗口和能排下整板的大平板用宽屏操作。 */
export function useWideWorkspace(original: boolean): boolean {
  return useMedia(
    original
      ? "(min-width: 768px)"
      : "(min-width: 768px) and (any-pointer: fine), (min-width: 960px) and (min-height: 540px)",
  );
}

function useMedia(media: string): boolean {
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
