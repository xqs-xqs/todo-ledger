import { useEffect, useRef } from "react";

import { copy } from "@/copy";
import { countInPool } from "@/domain/pools";
import { POOLS, type Item, type Pool } from "@/domain/types";
import { cn } from "@/lib/utils";

interface Props {
  pool: Pool;
  onChange: (pool: Pool) => void;
  /** 池子里的条目，标签上写每个池子有几条 */
  items: readonly Item[];
}

/** 按池子分页：一排可以横着滑的标签，每个写上池子里有几条。 */
export function PoolTabs({ pool, onChange, items }: Props) {
  // 回到这一页时选中的是后面的池子（比如灵感），把它滑进来
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pool]);

  return (
    <div role="tablist" className="-mx-4 overflow-x-auto px-4 pb-1">
      <div className="flex w-max gap-1.5">
        {POOLS.map((option) => (
          <button
            key={option}
            ref={option === pool ? selected : undefined}
            type="button"
            role="tab"
            aria-selected={option === pool}
            onClick={() => onChange(option)}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-full px-3 text-sm whitespace-nowrap transition-colors",
              "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
              option === pool
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-secondary-foreground hover:bg-secondary/80",
            )}
          >
            {copy.pools.names[option]}
            <span className="tabular-nums opacity-70">
              {countInPool(items, option)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
