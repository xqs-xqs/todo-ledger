import { QueryCache, QueryClient } from "@tanstack/react-query";

import { pb } from "./client";
import { classifyError } from "./errors";

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    // 任何读取发现登录失效，都回到登录页
    onError: (error) => {
      if (classifyError(error).kind === "auth") pb.authStore.clear();
    },
  }),
  defaultOptions: {
    queries: {
      // 切回前台（visibilitychange）、网络恢复时自动重新拉取，这是 TanStack Query 的默认行为
      retry: (failureCount, error) =>
        failureCount < 2 && classifyError(error).kind !== "auth",
    },
  },
});
