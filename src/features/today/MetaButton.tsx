import type { ReactNode } from "react";

import { copy } from "@/copy";
import { cn } from "@/lib/utils";

/**
 * 卡片上那一行小字（“原定 · 已拖 · 改期”“入池 · 已放”）做成按钮，点了打开操作记录（v0.5 2.3）。
 * 样子和原来的一行字一样，只是鼠标停上去有下划线。它是按钮，点它不打开编辑（src/lib/cardOpen.ts）。
 */
export function MetaButton({
  className,
  onOpen,
  children,
}: {
  className: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={copy.history.openMeta}
      className={cn(
        "focus-visible:ring-ring/50 block cursor-pointer rounded-sm text-left outline-none hover:underline focus-visible:ring-[3px]",
        className,
      )}
      onClick={onOpen}
    >
      {children}
    </button>
  );
}
