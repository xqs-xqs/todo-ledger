// 池子里设了截止日期的条目，到了截止前“提前几天”自动进日程（v0.3 M48）。和周期事项进日程（useRecurringEntry）
// 一样不靠定时任务：设备看到“该进了”就排进去。规则在 src/domain/due.ts（deadlineEntries、enterByDeadline）。
// 两台设备同时排同一条，后到的版本冲突，只成功一条；这里不提示，重新取一次就看到对方排好的。
// 服务器那边由钩子认出它、不拦每日上限（pb_hooks/items_checks.js 的 isDeadlineEntry）。
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { requireAuth } from "@/data/auth";
import { pb } from "@/data/client";
import { classifyError } from "@/data/errors";
import { useOffline } from "@/data/offline";
import { usePoolItems } from "@/data/queries";
import { submitWrites } from "@/data/writes";
import type { DateString } from "@/domain/dates";
import { deadlineEntries, enterByDeadline } from "@/domain/due";
import type { Item, Placed, Settings } from "@/domain/types";

/** 没连上、出了别的错时，过多久再试 */
const RETRY_AFTER_MS = 60_000;

/**
 * 日程数据和池子的条目都取到了，就看有没有到了截止前提前几天的，有就一条条排进去（每条一个 batch）。
 * 同一条、同一个版本、同一天只试一次：失败后重新取到的是新版本（别处排好了、或者改过），再按新的判断；
 * 没连上的过一分钟再试。设截止日期时已经在提前天数之内的，存上后重新取到就马上进来。
 * 补做、收尾的时候也排：截止已经过了才进的，本来就该出现在补做里。
 */
export function useDeadlineEntry(
  settings: Settings,
  today: DateString,
  items: readonly Item[] | undefined,
) {
  const pooled = usePoolItems().data;
  const queryClient = useQueryClient();
  const tried = useRef(new Set<string>());
  // 离线时不排：看到的是快照，可能早就在别处排过了；连上后重新取到最新的再判断
  const offline = useOffline();

  useEffect(() => {
    if (!items || !pooled || offline) return;
    const due = deadlineEntries(pooled, today, settings.due_lead_days).filter(
      (item) => !tried.current.has(attemptKey(item, today)),
    );
    if (due.length === 0) return;
    for (const item of due) tried.current.add(attemptKey(item, today));

    void (async () => {
      // 同一天排进去的几条，后一条的顺序值要算上前一条
      const placed: Placed[] = [...items];
      for (const item of due) {
        const result = enterByDeadline(item, {
          now: new Date(),
          settings,
          items: placed,
        });
        if (!result.ok) continue;
        try {
          requireAuth();
          await submitWrites(pb, result);
          placed.push({ ...item, ...result.updates[0]?.changes });
        } catch (error) {
          const kind = classifyError(error).kind;
          if (kind === "network" || kind === "unknown") {
            const key = attemptKey(item, today);
            setTimeout(() => tried.current.delete(key), RETRY_AFTER_MS);
          }
        }
      }
      await queryClient.invalidateQueries();
    })();
  }, [items, pooled, today, settings, queryClient, offline]);
}

/** 同一条、同一个版本、同一天只试一次 */
const attemptKey = (item: { id: string; version: number }, today: DateString) =>
  `${item.id}:${item.version}:${today}`;
