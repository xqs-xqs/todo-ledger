import { copy } from "@/copy";
import { addDays, weekday, type DateString } from "@/domain/dates";
import { countInPool } from "@/domain/pools";
import { countOnDay } from "@/domain/schedule";
import type { Item, Recurring, Settings } from "@/domain/types";
import {
  visibleGrid,
  isHidden,
  type ColumnLayout,
} from "@/features/pools/boardColumns";
import type { PoolTab } from "@/features/pools/poolTab";
import type { ListRef } from "@/features/drag/lists";
import type { Screen } from "@/features/home/views";
import type { TaskContext } from "@/features/appearance/QuietTask";
import { shortLabel } from "@/features/appearance/dayLabels";

import type { Design } from "@/lib/theme";
export type View = "pools" | "week" | "combo";
export type Board = TaskContext & {
  view: View;
  style: Design;
  wide: boolean;
  pooled: readonly Item[];
  recurring: readonly Recurring[];
  pools: Section[];
  days: Section[];
  go: (screen: Screen) => void;

  openPool: (id: PoolTab) => void;
};
export type Section = {
  id: string;
  title: string;
  label: string;
  list: ListRef | null;
  count: number;
  limit: number | null;
};

export function poolSections(
  layout: ColumnLayout,
  settings: Pick<Settings, "pool_limits">,
  items: Parameters<typeof countInPool>[0],
  recurring: readonly Pick<Recurring, "stopped">[],
): Section[] {
  const pools: PoolTab[] = isHidden(layout, "idea") ? [] : ["idea"];
  pools.push(...visibleGrid(layout));
  return pools.map((id) =>
    id === "recurring"
      ? {
          id,
          title: copy.recurring.name,
          label: "",
          list: null,
          count: recurring.filter((entry) => !entry.stopped).length,
          limit: null,
        }
      : {
          id,
          title: copy.pools.names[id],
          label: "",
          list: { kind: "pool", pool: id },
          count: countInPool(items, id),
          limit: settings.pool_limits[id],
        },
  );
}

export function daySections(
  dates: DateString[],
  today: string,
  settings: Pick<Settings, "daily_limit">,
  items: Parameters<typeof countOnDay>[0],
): Section[] {
  return dates.map((date) => ({
    id: date,
    title:
      date === today
        ? copy.scheduleModes.today
        : date === addDays(today, 1)
          ? copy.schedule.tomorrow
          : weekdayName(date),
    label: shortLabel(date),
    list: { kind: "day", date },
    count: countOnDay(items, date),
    limit: settings.daily_limit,
  }));
}

export const weekdayName = (date: string) =>
  copy.dates.weekdays[weekday(date)]!;
export const isFull = ({ count, limit }: Section) =>
  limit !== null && count >= limit;
export function capacityStatus(s: Section, short = false) {
  if (s.limit === null || s.count < s.limit) return "";
  if (s.count === s.limit)
    return short ? copy.board.overview.full : copy.overview.full;
  return copy.overview.over(s.count - s.limit, short);
}
export function ratio({ count, limit }: Pick<Section, "limit" | "count">) {
  if (limit === null) return 0;
  return limit > 0 ? Math.min(1, count / limit) : count > 0 ? 1 : 0;
}
export function describe(s: Section) {
  const amount =
    s.limit === null
      ? copy.overview.active(s.count)
      : copy.overview.load(
          s.list?.kind === "day",
          s.count,
          s.limit,
          capacityStatus(s),
        );
  return [s.title, s.label, amount].filter(Boolean).join("，");
}
