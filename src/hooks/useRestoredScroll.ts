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

/** 整个页面的滚动位置（今天列表、手机上的池子页这种页面自己滚的）。 */
export function useRestoredWindowScroll(key: string, ready: boolean): void {
  const restoredFor = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || restoredFor.current === key) return;
    restoredFor.current = key;
    const saved = readScroll(key);
    if (saved) window.scrollTo(saved.left, saved.top);
  }, [key, ready]);

  useEffect(
    () =>
      onScrollStop(window, () =>
        writeScroll(key, { left: window.scrollX, top: window.scrollY }),
      ),
    [key],
  );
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
