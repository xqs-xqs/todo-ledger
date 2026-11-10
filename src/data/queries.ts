// 读取用的 hook。写入走 src/hooks/useSubmit.ts。
import { useQuery } from "@tanstack/react-query";

import { refreshAuth, requireAuth } from "./auth";
import { pb } from "./client";
import { fetchSettings } from "./settings";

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
