import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { copy } from "@/copy";
import { activeItemsQuery, poolItemsQuery } from "@/data/queries";
import { expiredQueue } from "@/domain/expiry";
import { dueReminderCheck, reminderRemaining } from "@/domain/reminder";
import type { Settings } from "@/domain/types";
import { isDesktop, notify, onMinuteTick } from "@/lib/desktop";

/** 判定过的记在本机：每台设备各管各的。 */
const STORAGE_KEY = "todo-ledger:reminder-checked";

/**
 * 收尾提醒，只在 Windows 外壳里生效。外壳每分钟叫一次（窗口藏在托盘里也照样叫），
 * 打开时、设置变了时也查一次。到了提醒时间先重新取任务和池子（可能已经在手机上处理完了），
 * 还有没处理的任务、或者事项池里有放太久的（收尾第 2 步要处理），就弹通知。
 * 规则在 src/domain/reminder.ts。设置在托盘里也会隔几分钟重取（useSettings），别处改的提醒时间用得上。
 */
export function useReviewReminder(settings: Settings) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isDesktop()) return;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const due = dueReminderCheck(
          new Date(),
          settings,
          localStorage.getItem(STORAGE_KEY),
        );
        if (!due) return;
        const [items, pooled] = await Promise.all([
          queryClient.fetchQuery({
            ...activeItemsQuery(due.today),
            staleTime: 0,
          }),
          queryClient.fetchQuery({ ...poolItemsQuery(), staleTime: 0 }),
        ]);
        const tasks = reminderRemaining(items, due.today);
        const expired = expiredQueue(pooled, due.today, settings).length;
        if (tasks > 0 || expired > 0) {
          await notify(copy.reminder.title, copy.reminder.body(tasks, expired));
        }
        localStorage.setItem(STORAGE_KEY, due.key);
      } catch (error) {
        // 没连上服务器、通知没发出去之类的，下一分钟再试
        console.error(error);
      } finally {
        checking = false;
      }
    };

    void check();
    return onMinuteTick(() => void check());
  }, [settings, queryClient]);
}
