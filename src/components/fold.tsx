// 长内容折叠（v0.4 1.2）：标题或备注超过 6 行就只显示 6 行，末尾“展开 / 收起”。
// 一张卡片一个开关（useFold），标题、备注各自量；展开了哪些每台设备各自记住（src/lib/expanded.ts）。
import { useLayoutEffect, useRef, type ReactNode } from "react";

import { copy } from "@/copy";
import type { FoldState } from "@/hooks/useFold";
import { cn } from "@/lib/utils";

/** 超过几行折叠。是版面，不是规则的阈值，不进设置（见 milestones.md 阶段 1）。改了要一起改下面的 max-h-[6lh] */
const FOLD_LINES = 6;

/**
 * 折叠的一块。收起时最多 6 行高（按这一块自己的行高），多出的裁掉。
 * 用 overflow: clip 不用 hidden：hidden 会让这一块自成一个排版区域，整块躲开右上角浮着的图标，
 * 第二行起就占不满宽度了（1.1）。clip 只裁、不改排版。
 * 量的是里面那层的实际高度，展开着也照样量，这样展开后“收起”还在。
 */
export function Fold({
  fold,
  part,
  className,
  children,
}: {
  fold: FoldState;
  part: string;
  className?: string;
  children: ReactNode;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const { report } = fold;

  useLayoutEffect(() => {
    const box = outer.current;
    const content = inner.current;
    if (!box || !content) return;
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(box).lineHeight);
      // 行高是 normal 之类量不出来的，当作没超
      const limit = Number.isFinite(lineHeight) ? lineHeight * FOLD_LINES : 0;
      report(part, limit > 0 && content.offsetHeight > limit + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => {
      observer.disconnect();
      report(part, false);
    };
  }, [part, report]);

  return (
    <div
      ref={outer}
      className={cn(className, !fold.expanded && "max-h-[6lh] overflow-clip")}
    >
      <div ref={inner}>{children}</div>
    </div>
  );
}

/** 卡片上的“展开 / 收起”，超过行数时才有。 */
export function FoldToggle({ fold }: { fold: FoldState }) {
  if (!fold.overflowing) return null;
  return (
    <button
      type="button"
      aria-expanded={fold.expanded}
      className="text-primary focus-visible:ring-ring/50 rounded-sm text-sm outline-none hover:underline focus-visible:ring-[3px]"
      onClick={fold.toggle}
    >
      {fold.expanded ? copy.fold.collapse : copy.fold.expand}
    </button>
  );
}
