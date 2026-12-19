import { DeadlineText } from "@/components/deadline-text";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import { isExpired, pooledDate, pooledDays } from "@/domain/expiry";
import type { Item, Settings } from "@/domain/types";
import { MetaButton } from "@/features/today/MetaButton";
import { formatPoolMeta } from "@/lib/format";

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  /** 给了就是个按钮：点了打开操作记录（v0.5 2.3） */
  onOpen?: () => void;
}

/**
 * 池子卡片上的“入池 10/1 · 已放 39 天 · 续期 2 次”。过期了的整行用橙色，最后写“放太久（超过 14 天）”
 * （收尾第 2 步会要求处理它；写出这个池子的过期天数，免得当成截止日期）；没过期的用弱化色。
 * 设了截止日期的（v0.3）前面多一段“截止 12/1 · 还有 10 天”，颜色按离截止还有几天，和过期各管各的。
 */
export function PoolMeta({ item, today, settings, onOpen }: Props) {
  const expired = isExpired(item, today, settings);
  const text = formatPoolMeta(
    item,
    {
      pooledDate: pooledDate(item, settings.day_boundary),
      days: pooledDays(item, today, settings.day_boundary),
      expiredAfter: expired ? settings.pool_expiry_days[item.pool] : null,
    },
    today,
  );
  const content = (
    <>
      <DeadlineText item={item} today={today} lead={settings.due_lead_days} />
      {item.due_date !== "" && (
        <span className="text-muted-foreground">{copy.task.separator}</span>
      )}
      <span className={expired ? "text-delay-2" : "text-muted-foreground"}>
        {text}
      </span>
    </>
  );
  if (!onOpen) return <p className="text-xs">{content}</p>;
  return (
    <MetaButton className="text-xs" onOpen={onOpen}>
      {content}
    </MetaButton>
  );
}
