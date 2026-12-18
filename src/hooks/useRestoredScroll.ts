import { useEffect, useRef, useState } from "react";

import { readScroll, writeScroll } from "@/lib/scrollMemory";

/** 滚动停下来多久后记一次位置（一直在滚时不用每一下都存） */
const SAVE_DELAY = 150;

/**
 * 一个能滚动的元素（看板、看板里的一列）：滚动停下后记住位置；内容出来以后（ready）滚回上次的位置。
 * 返回给这个元素的 ref。key 是 null 时什么都不做。key 变了（比如换了一个池子）就按新的 key 再滚一次。
 */
export function useRestoredScroll(
  key: string | null,
  ready = true,
): (node: HTMLElement | null) => void {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const restoredFor = useRef<string | null>(null);

  useEffect(() => {
    if (!node || !key || !ready || restoredFor.current === key) return;
    restoredFor.current = key;
    const saved = readScroll(key);
    if (saved) node.scrollTo(saved.left, saved.top);
  }, [node, key, ready]);

  useEffect(() => {
    if (!node || !key) return;
    return onScrollStop(node, () =>
      writeScroll(key, { left: node.scrollLeft, top: node.scrollTop }),
    );
  }, [node, key]);

  return setNode;
}

/** 页面自己滚动时记住位置。嵌在其他页面里的内容传 null，由外层负责。 */
export function useRestoredWindowScroll(
  key: string | null,
  ready: boolean,
): void {
  const restoredFor = useRef<string | null>(null);

  useEffect(() => {
    if (!key || !ready || restoredFor.current === key) return;
    const saved = readScroll(key);
    // 长标题量完行数才会加上“展开”。等布局确定再定位，避免浏览器多滚一行。
    const frame = requestAnimationFrame(() => {
      restoredFor.current = key;
      window.scrollTo(saved?.left ?? 0, saved?.top ?? 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [key, ready]);

  useEffect(() => {
    if (!key) return;
    return onScrollStop(window, () =>
      writeScroll(key, { left: window.scrollX, top: window.scrollY }),
    );
  }, [key]);
}

function onScrollStop(target: HTMLElement | Window, save: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const handle = () => {
    clearTimeout(timer);
    timer = setTimeout(save, SAVE_DELAY);
  };
  target.addEventListener("scroll", handle, { passive: true });
  return () => {
    clearTimeout(timer);
    target.removeEventListener("scroll", handle);
  };
}
