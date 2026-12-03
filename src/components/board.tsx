// 看板：一排列，放不下时横着滚；每列的标题固定，下面的内容自己上下滚。
// 事项池看板（每池一列）、周视图（每天一列）、组合视图共用。
// 给了 scrollKey 的，滚到哪记在本机，关掉程序再打开滚回去。
import type { CSSProperties, ReactNode } from "react";

import { useRestoredScroll } from "@/hooks/useRestoredScroll";
import { cn } from "@/lib/utils";

export function Board({
  children,
  className,
  style,
  scrollKey = null,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** 横着滚到哪，记在这个键下 */
  scrollKey?: string | null;
}) {
  const scrollRef = useRestoredScroll(scrollKey);
  return (
    <div
      ref={scrollRef}
      className={cn("flex min-h-0 gap-3 overflow-x-auto pb-2", className)}
      style={style}
    >
      {children}
    </div>
  );
}

interface ColumnProps {
  title: string;
  /** 标题旁边的小字，比如“今天” */
  badge?: string;
  /** 名额，比如“18/20” */
  count?: string;
  /** 满了：名额标红 */
  full?: boolean;
  /** 标题右边的按钮 */
  actions?: ReactNode;
  /** 列宽由调用方定：池子是固定宽度，周视图的七天平分 */
  className?: string;
  /** 能拖宽窄的列（灵感、组合视图的今天明天）宽度写在这里 */
  style?: CSSProperties;
  /** 拖拽时接住卡片的区域就是整列 */
  dropRef?: (node: HTMLElement | null) => void;
  /** 有卡片拖到这一列上方：能放就亮起来，放不下（比如那天满了）标红 */
  highlight?: "accept" | "reject" | null;
  /** 这一列上下滚到哪，记在这个键下 */
  scrollKey?: string | null;
  /** 页面上的 id，缩略图点了用它滚到这一列 */
  id?: string;
  /** 给了的话标题能点：事项池看板里点池子名进这个池子自己的一页（v0.5 1.6） */
  onOpen?: () => void;
  /** 标题能点时读屏念的字，比如“打开待看文章这一页” */
  openLabel?: string;
  children: ReactNode;
}

export function BoardColumn({
  title,
  badge,
  count,
  full = false,
  actions,
  className,
  style,
  dropRef,
  highlight,
  scrollKey = null,
  id,
  onOpen,
  openLabel,
  children,
}: ColumnProps) {
  const scrollRef = useRestoredScroll(scrollKey);
  return (
    <section
      ref={dropRef}
      id={id}
      aria-label={title}
      className={cn(
        "bg-secondary/60 flex h-full shrink-0 flex-col rounded-xl transition-shadow",
        highlight === "accept" && "ring-primary ring-2",
        highlight === "reject" && "ring-destructive ring-2",
        className,
      )}
      style={style}
    >
      <header className="flex min-h-11 items-center gap-2 px-3 pt-1.5">
        <h2 className="min-w-0 truncate text-sm font-semibold">
          {onOpen ? (
            <button
              type="button"
              className="focus-visible:ring-ring/50 max-w-full truncate rounded-sm outline-none hover:underline focus-visible:ring-[3px]"
              aria-label={openLabel}
              title={openLabel}
              onClick={onOpen}
            >
              {title}
            </button>
          ) : (
            title
          )}
        </h2>
        {badge && (
          <span className="bg-primary text-primary-foreground shrink-0 rounded-full px-1.5 text-xs leading-5">
            {badge}
          </span>
        )}
        {count && (
          <span
            className={cn(
              "shrink-0 text-xs tabular-nums",
              full ? "text-destructive font-medium" : "text-muted-foreground",
            )}
          >
            {count}
          </span>
        )}
        <div className="-mr-1.5 ml-auto flex shrink-0 items-center">
          {actions}
        </div>
      </header>
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pt-1 pb-2"
      >
        {children}
      </div>
    </section>
  );
}

/** 列里没有东西时的一行小字（整页的空状态太高，放在列里不合适）。 */
export function ColumnEmpty({ text }: { text: string }) {
  return (
    <p className="text-muted-foreground px-1 py-6 text-center text-sm">
      {text}
    </p>
  );
}
