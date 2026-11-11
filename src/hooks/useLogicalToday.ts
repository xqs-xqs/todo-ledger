import { useEffect, useState } from "react";

import { logicalDate, type DateString } from "@/domain/dates";
import { onWindowFocused } from "@/lib/desktop";

/**
 * 逻辑今天（按日界线算）。每分钟和切回前台时重新算一次，
 * 所以跨过日界线后不用刷新页面，“今天”会自己变。
 */
export function useLogicalToday(dayBoundary: string): DateString {
  const compute = () => logicalDate(new Date(), dayBoundary);
  const [today, setToday] = useState(compute);

  useEffect(() => {
    const update = () => setToday(logicalDate(new Date(), dayBoundary));
    update();
    const timer = setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    // Windows 外壳的窗口从托盘打开时没有 visibilitychange，靠外壳的信号
    const stopShellListener = onWindowFocused(update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
      stopShellListener();
    };
  }, [dayBoundary]);

  return today;
}
