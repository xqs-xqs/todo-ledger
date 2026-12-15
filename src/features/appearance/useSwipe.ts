import { useContext, useRef, type TouchEvent } from "react";
import { DragStateContext } from "@/features/drag/state";

type Gesture = {
  x: number;
  y: number;
  time: number;
  node: HTMLElement;
  offset: number;
  reduce: boolean;
};
// 横滑时只带动手指下的内容。抬手换页，短滑回到原位，不打断垂直滚动和长按排序。
export function useSwipe(switchBy: (direction: number) => void) {
  const { dragged } = useContext(DragStateContext);
  const start = useRef<Gesture | null>(null);
  function restore() {
    const s = start.current;
    start.current = null;
    if (!s?.offset) return;
    s.node.style.removeProperty("translate");
    s.node.animate([{ translate: s.offset + "px" }, { translate: "0px" }], {
      duration: 215,
      easing: "cubic-bezier(.2,.7,.15,1)",
    });
  }
  return {
    onTouchStart(e: TouchEvent<HTMLElement>) {
      restore();
      const t = e.touches[0];
      if (
        !t ||
        e.touches.length !== 1 ||
        !(e.target instanceof Element) ||
        !e.currentTarget.contains(e.target) ||
        e.target.closest("textarea,input,[role=dialog],.is-editing")
      )
        return;
      start.current = {
        x: t.clientX,
        y: t.clientY,
        time: e.timeStamp,
        node: e.currentTarget,
        offset: 0,
        reduce: matchMedia("(prefers-reduced-motion:reduce)").matches,
      };
    },
    onTouchCancel: restore,
    onTouchMove(e: TouchEvent<HTMLElement>) {
      const s = start.current,
        t = e.touches[0];
      if (!s || !t) return;
      const x = t.clientX - s.x,
        y = t.clientY - s.y;
      if (
        dragged ||
        e.touches.length !== 1 ||
        (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x))
      )
        return restore();
      if (s.reduce || Math.abs(x) < 7) return;
      s.offset = Math.tanh(x / 175) * 48;
      s.node.style.translate = s.offset + "px";
    },
    onTouchEnd(e: TouchEvent<HTMLElement>) {
      const s = start.current,
        t = e.changedTouches[0];
      restore();
      if (
        !s ||
        !t ||
        dragged ||
        (e.timeStamp - s.time > 680 &&
          (e.target as Element).closest("[data-card]")) ||
        e.touches.length ||
        !e.currentTarget.contains(e.target as Node)
      )
        return;
      const x = t.clientX - s.x,
        y = t.clientY - s.y;
      if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.7)
        switchBy(x < 0 ? 1 : -1);
    },
  };
}
