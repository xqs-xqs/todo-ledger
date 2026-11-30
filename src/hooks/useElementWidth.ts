import { useCallback, useState } from "react";

/**
 * 量一个元素有多宽，窗口一变跟着变（ResizeObserver）。返回给这个元素的 ref 和宽度；还没量到时是 undefined。
 */
export function useElementWidth(): [
  (node: HTMLElement | null) => (() => void) | void,
  number | undefined,
] {
  const [width, setWidth] = useState<number>();
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    setWidth(node.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(node);
    // React 19：ref 回调返回的函数在元素卸下时调用
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
