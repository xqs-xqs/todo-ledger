// 周期事项到了第一个提醒日自动进日程（M36）。不靠定时任务（和顺延一样）：设备看到“该进了”就建这一期。
// 规则在 src/domain/recurring.ts（dueForEntry、enterSchedule）。两台设备同时建，后到的周期事项版本冲突，
// 只成功一条；这里不提示，重新取一次就看到对方建好的那条。
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { requireAuth } from "@/data/auth";
import { pb } from "@/data/client";
import { classifyError } from "@/data/errors";
import { newRecordId } from "@/data/ids";
import { useOffline } from "@/data/offline";
import { useRecurring } from "@/data/queries";
import { submitWrites } from "@/data/writes";
import type { DateString } from "@/domain/dates";
import { dueForEntry, enterSchedule } from "@/domain/recurring";
import type { Item, Placed, Settings } from "@/domain/types";

/** 没连上、出了别的错时，过多久再试 */
const RETRY_AFTER_MS = 60_000;

/**
 * 日程数据和周期事项都取到了，就看有没有该进日程的，有就一条条建（每条一个 batch）。
 * 同一条周期事项、同一个版本只试一次：失败后重新取到的是新版本（别处建好了、或者改过），再按新的判断；
 * 没连上的过一分钟再试。补做、收尾的时候也建：过了到期日才建的，本来就该出现在补做里。
 */
export function useRecurringEntry(
  settings: Settings,
  today: DateString,
  items: readonly Item[] | undefined,
) {
  const recurring = useRecurring().data;
  const queryClient = useQueryClient();
  const tried = useRef(new Set<string>());
  // 离线时不建（v0.2）：看到的是快照，可能早就在别处建过了；连上后重新取到最新的再判断
  const offline = useOffline();

  useEffect(() => {
    if (!items || !recurring || offline) return;
    const due = dueForEntry(recurring, items, today).filter(
      (entry) => !tried.current.has(attemptKey(entry, today)),
    );
    if (due.length === 0) return;
    for (const entry of due) tried.current.add(attemptKey(entry, today));

    void (async () => {
      // 同一天排进去的几条，后一条的顺序值要算上前一条
      const placed: Placed[] = [...items];
      for (const entry of due) {
        const result = enterSchedule(
          entry,
          { id: newRecordId() },
          { now: new Date(), settings, items: placed },
        );
        if (!result.ok) continue;
        try {
          requireAuth();
          await submitWrites(pb, result);
          placed.push(
            ...result.creates.map((item) => ({ ...item, pooled_at: "" })),
          );
        } catch (error) {
          const kind = classifyError(error).kind;
          if (kind === "network" || kind === "unknown") {
            const key = attemptKey(entry, today);
            setTimeout(() => tried.current.delete(key), RETRY_AFTER_MS);
          }
        }
      }
      await queryClient.invalidateQueries();
    })();
  }, [items, recurring, today, settings, queryClient, offline]);
}

/** 同一条周期事项、同一个版本、同一天只试一次 */
const attemptKey = (
  entry: { id: string; version: number },
  today: DateString,
) => `${entry.id}:${entry.version}:${today}`;
