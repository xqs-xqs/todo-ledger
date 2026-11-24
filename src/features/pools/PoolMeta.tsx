import type { DateString } from "@/domain/dates";
import { isExpired, pooledDate, pooledDays } from "@/domain/expiry";
import type { Item, Settings } from "@/domain/types";
import { formatPoolMeta } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
}

/**
 * 池子卡片上的“入池 10/1 · 已放 39 天 · 续期 2 次”。过期了的整行用橙色，最后写“已过期”
 * （收尾第 2 步会要求处理它）；没过期的用弱化色。
 */
export function PoolMeta({ item, today, settings }: Props) {
  const expired = isExpired(item, today, settings);
  const text = formatPoolMeta(
    item,
    {
      pooledDate: pooledDate(item, settings.day_boundary),
      days: pooledDays(item, today, settings.day_boundary),
      expired,
    },
    today,
  );
  return (
    <p
      className={cn(
        "text-xs",
        expired ? "text-delay-2" : "text-muted-foreground",
      )}
    >
      {text}
    </p>
  );
}
