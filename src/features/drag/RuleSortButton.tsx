import { ArrowDownUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { inRuleOrder, sortByRule, type ListRef } from "@/domain/order";
import type { Item } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";

interface Props {
  list: ListRef;
  /** 列表所在的那一份数据（日程或池子），不用先挑出来 */
  items: readonly Item[];
  /** icon：列头上的小图标；text：列表上面一行靠右、带字的按钮 */
  variant?: "icon" | "text";
}

/**
 * 按规则重排：手动拖过的列表回到规则的顺序（日程按原定日期，池子按入池时间，新的在上）。
 * 列表本来就是规则的顺序时不显示，所以它只在拖过之后出现。
 */
export function RuleSortButton({ list, items, variant = "icon" }: Props) {
  const { reorder, busy } = useSubmit();
  if (inRuleOrder(items, list)) return null;

  const sort = () => {
    void reorder(sortByRule(items, list), { retry: sort });
  };
  return variant === "icon" ? (
    <Button
      variant="ghost"
      size="icon"
      className="text-muted-foreground size-8"
      aria-label={copy.order.ruleSort}
      title={copy.order.ruleSort}
      disabled={busy}
      onClick={sort}
    >
      <ArrowDownUp />
    </Button>
  ) : (
    <div className="flex justify-end">
      <Button
        variant="ghost"
        size="sm"
        className="text-muted-foreground -my-1"
        disabled={busy}
        onClick={sort}
      >
        <ArrowDownUp />
        {copy.order.ruleSort}
      </Button>
    </div>
  );
}
