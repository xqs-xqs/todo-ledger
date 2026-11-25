import { copy } from "@/copy";
import { usePoolItems } from "@/data/queries";
import { countInPool } from "@/domain/pools";
import type { Pool, Settings } from "@/domain/types";
import { cn } from "@/lib/utils";

import { overviewPools } from "./boardColumns";
import { ColumnsButton } from "./ColumnsDialog";
import { poolColumnId } from "./poolColumnId";
import { useBoardColumns } from "./useBoardColumns";

/**
 * 看板上面的缩略图：每个池子一根小竖条，高度是名额用了多少（条数 ÷ 上限），一眼看出哪个池子该清了。
 * 满了（含超过上限）竖条变红，下面多一个“满”字，和列头的名额一样；快满了多少看高度，
 * 不另设“快满”的阈值（阈值都从设置读，这一档没有设置项）。
 * 点一个池子，看板滚到那一列，那一列闪一下。事项池视图和组合视图用。
 * 顺序和看板一样，看板里隐藏的池子这里也不画（M43）；最右边是“调整列”的按钮。
 */
export function PoolOverview({ settings }: { settings: Settings }) {
  const query = usePoolItems();
  const layout = useBoardColumns();
  if (!query.data) return null;
  const items = query.data;

  return (
    <div className="flex shrink-0 items-start gap-2">
      <nav
        aria-label={copy.board.overview.label}
        className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto"
      >
        {overviewPools(layout).map((pool) => {
          const count = countInPool(items, pool);
          const limit = settings.pool_limits[pool];
          const full = count >= limit;
          const name = copy.pools.names[pool];
          const label = copy.board.overview.bar(name, count, limit);
          return (
            <button
              key={pool}
              type="button"
              title={label}
              aria-label={label}
              onClick={() => jumpTo(pool)}
              className={cn(
                "flex w-16 shrink-0 flex-col items-center gap-1 rounded-lg px-1 pt-1.5 pb-1 transition-colors",
                "hover:bg-secondary focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
              )}
            >
              {/* 竖条：底下的浅色是上限，实心部分是已用的；从底边长起，顶上 4px 圆角 */}
              <span
                className={cn(
                  "flex h-9 w-3 items-end rounded-t-[4px]",
                  // 底色是同一个颜色的浅一档：日间、夜间都看得出上限在哪
                  full ? "bg-destructive/25" : "bg-primary/25",
                )}
              >
                <span
                  className={cn(
                    "w-full rounded-t-[4px]",
                    full ? "bg-destructive" : "bg-primary",
                  )}
                  style={{ height: `${fill(count, limit) * 100}%` }}
                />
              </span>
              <span className="text-foreground max-w-full truncate text-xs">
                {name}
              </span>
              <span className="text-muted-foreground text-[11px] leading-none tabular-nums">
                {copy.board.count(count, limit)}
                {full && (
                  <span className="text-foreground ml-0.5 font-medium">
                    {copy.board.overview.full}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </nav>
      <ColumnsButton />
    </div>
  );
}

/** 用了多少名额，0 到 1；上限是 0 时有条目就算满 */
function fill(count: number, limit: number): number {
  if (limit <= 0) return count > 0 ? 1 : 0;
  return Math.min(1, count / limit);
}

/** 滚到那一列，闪一下让眼睛找到它 */
function jumpTo(pool: Pool) {
  const column = document.getElementById(poolColumnId(pool));
  if (!column) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  column.scrollIntoView({
    behavior: still ? "auto" : "smooth",
    block: "nearest",
    inline: "nearest",
  });
  if (still) return;
  column.animate(
    [
      { boxShadow: "0 0 0 3px var(--primary)" },
      { boxShadow: "0 0 0 3px transparent" },
    ],
    { duration: 1200, easing: "ease-out" },
  );
}
