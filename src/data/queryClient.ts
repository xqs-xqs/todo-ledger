import { QueryCache, QueryClient, focusManager } from "@tanstack/react-query";

import { onWindowFocused } from "../lib/desktop";
import { pb } from "./client";
import { classifyError } from "./errors";
import { setOnReconnect } from "./offline";

// “切回前台”默认只看页面的可见性。Windows 外壳的窗口藏进托盘再打开时页面一直算可见，
// 所以再加上外壳发来的信号；浏览器和手机上还是原来的行为。
focusManager.setEventListener((handleFocus) => {
  if (typeof window === "undefined") return;
  const onVisibilityChange = () => handleFocus();
  window.addEventListener("visibilitychange", onVisibilityChange, false);
  const stopShellListener = onWindowFocused(() => handleFocus());
  return () => {
    window.removeEventListener("visibilitychange", onVisibilityChange);
    stopShellListener();
  };
});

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
      // 浏览器说没网时也照常去取（默认会暂停、一直停在“加载中”）：取不到时改用本机的快照，
      // 离线也看得到（v0.2 M41，src/data/snapshot.ts）
      networkMode: "always",
    },
  },
});

// 离线后又连上了服务器：全部重新取一次，界面和快照都换成最新的
setOnReconnect(() => void queryClient.invalidateQueries());
