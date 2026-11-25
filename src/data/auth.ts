// 登录状态。只有一个用户，账号在后台的 users 表里建；登录信息由 SDK 存在 localStorage。
import { ClientResponseError } from "pocketbase";
import { useSyncExternalStore } from "react";

import { pb } from "./client";
import { AuthExpiredError } from "./errors";
import { snapshots } from "./snapshot";

const subscribe = (onChange: () => void) => pb.authStore.onChange(onChange);

/** 当前是否登录（本机保存的登录信息存在且没过期）。 */
export function useLoggedIn(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => pb.authStore.isValid,
    () => false,
  );
}

export async function login(email: string, password: string): Promise<void> {
  await pb.collection("users").authWithPassword(email, password);
}

/** 退出登录：本机的数据快照（离线时看的）一起清掉。 */
export function logout(): void {
  pb.authStore.clear();
  snapshots.clear();
}

/**
 * 每次请求前先在本机确认登录没过期。
 * 过期的登录信息 PocketBase 不报错，而是当成未登录：列表会返回空，看起来像“今天没有任务”。
 */
export function requireAuth(): void {
  if (!pb.authStore.isValid) {
    pb.authStore.clear();
    throw new AuthExpiredError();
  }
}

/** 续期登录，打开应用和切回前台时调用；服务器说账号无效就退出登录，没连上就先不管。 */
export async function refreshAuth(): Promise<true> {
  requireAuth();
  try {
    await pb.collection("users").authRefresh();
  } catch (error) {
    if (
      error instanceof ClientResponseError &&
      [401, 403, 404].includes(error.status)
    ) {
      pb.authStore.clear();
    }
    throw error;
  }
  return true;
}
