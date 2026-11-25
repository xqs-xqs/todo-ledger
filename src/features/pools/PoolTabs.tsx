import { useEffect, useRef } from "react";

import { copy } from "@/copy";
import { countInPool } from "@/domain/pools";
import { POOLS, type Item } from "@/domain/types";
import { cn } from "@/lib/utils";

import { RECURRING_TAB, type PoolTab } from "./poolTab";

interface Props {
  pool: PoolTab;
  onChange: (pool: PoolTab) => void;
  /** 池子里的条目，标签上写每个池子有几条 */
  items: readonly Item[];
  /**
   * 要不要最后一个“周期事项”标签（事项池页要，收尾的计划明天不要）：要的话给在用的有几条，
   * 还没取到是 undefined
   */
  recurring?: { count: number | undefined };
}

/** 按池子分页：一排可以横着滑的标签，每个写上池子里有几条；事项池页最后还有一个周期事项。 */
export function PoolTabs({ pool, onChange, items, recurring }: Props) {
  const tabs: readonly PoolTab[] = recurring
    ? [...POOLS, RECURRING_TAB]
    : POOLS;
  // 回到这一页时选中的是后面的池子（比如灵感），把它滑进来
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pool]);

  return (
    <div role="tablist" className="-mx-4 overflow-x-auto px-4 pb-1">
      <div className="flex w-max gap-1.5">
        {tabs.map((option) => (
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
            {option === RECURRING_TAB
              ? copy.recurring.name
              : copy.pools.names[option]}
            <span className="tabular-nums opacity-70">
              {option === RECURRING_TAB
                ? recurring?.count
                : countInPool(items, option)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
