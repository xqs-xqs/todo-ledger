// 点卡片打开编辑（v0.5 1.1）：池子卡片、日程卡片共用。
import type { KeyboardEvent, MouseEvent } from "react";

/**
 * 卡片里本来就有自己用处的地方：标题的链接、勾选框、清单的方框、“展开 / 收起”、右上角的图标，
 * 以后的网址（1.5）也是链接。点它们各管各的，不打开编辑。
 */
const OWN_USE =
  "a, button, input, textarea, select, label, [role=button], [role=checkbox]";

/** 卡片最外层要加的：点空白处、键盘聚焦后按回车，打开编辑。 */
export interface CardOpenProps {
  tabIndex?: number;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  className?: string;
}

/**
 * 给了 open 才能点开（已完成的、过去某天里的、收尾里的不给）。
 * - 卡片里打开的对话框渲染在页面最外层，但在 React 的组件树上还在卡片里面，
 *   对话框里的点击会沿着组件树传到卡片上，所以只认 DOM 上真的在卡片里面的点击（和拖动的 insideOnly 同一个道理）。
 * - 在卡片上拖着选一段字，松手时也是一次点击：选区不是空的就不打开。
 * - 拖动（鼠标挪过 6px、手机长按）完松手的那次点击 dnd-kit 会吞掉，这里不用管。
 */
export function cardOpenProps(open: (() => void) | undefined): CardOpenProps {
  if (!open) return {};
  return {
    tabIndex: 0,
    className:
      "cursor-pointer focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
    onClick(event) {
      const card = event.currentTarget;
      const target = event.target as Element;
      if (!card.contains(target)) return;
      const own = target.closest(OWN_USE);
      if (own && card.contains(own)) return;
      const selection = window.getSelection();
      if (
        selection &&
        !selection.isCollapsed &&
        card.contains(selection.anchorNode)
      ) {
        return;
      }
      open();
    },
    onKeyDown(event) {
      // 只认焦点在卡片本身：卡片里的按钮按回车照旧是按按钮
      if (event.target !== event.currentTarget || event.key !== "Enter") return;
      event.preventDefault();
      open();
    },
  };
}
