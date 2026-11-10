// 读取用的 hook。写入走 src/hooks/useSubmit.ts。
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { DateString } from "../domain/dates";
import { refreshAuth, requireAuth } from "./auth";
import { pb } from "./client";
import { fetchActiveItems } from "./items";
import { fetchSettings } from "./settings";
import { fetchTagUses, fetchTags } from "./tags";

export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: () => {
      requireAuth();
      return fetchSettings(pb);
    },
  });
}

/** 打开应用、切回前台时续期登录，半小时内不重复。 */
export function useAuthRefresh() {
  useQuery({
    queryKey: ["auth-refresh"],
    queryFn: refreshAuth,
    staleTime: 30 * 60_000,
    retry: false,
  });
}

/** 日程里还没处理的任务和今天完成的，见 fetchActiveItems。 */
export function useActiveItems(today: DateString) {
  return useQuery({
    queryKey: ["items", "active", today],
    queryFn: () => {
      requireAuth();
      return fetchActiveItems(pb, today);
    },
    // 跨过日界线换了查询条件时，先显示旧的，不闪“加载中”
    placeholderData: keepPreviousData,
  });
}

/** 标签和它们的使用记录，标签选择器用来排序。 */
export function useTags() {
  const tags = useQuery({
    queryKey: ["tags"],
    queryFn: () => {
      requireAuth();
      return fetchTags(pb);
    },
  });
  const uses = useQuery({
    queryKey: ["tag-uses"],
    queryFn: () => {
      requireAuth();
      return fetchTagUses(pb);
    },
  });
  return { tags, uses };
}
