// 实时推送：别的设备改了条目、设置、周期事项或标签，服务器马上通知这台设备，收到就重新取一次。
// 只拿通知当“该重新取了”的信号，不拿推过来的记录直接改本机的数据：仍以服务器为准，
// 和切回前台时重新取走的是同一条路（TanStack Query 的 invalidate），版本号、名额这些都不用另外处理。
// 推送是 PocketBase 自带的 realtime（一条一直开着的 SSE 连接），访问规则和普通读取一样要登录。
import { checkForNewVersion } from "../lib/newVersion";
import { pb } from "./client";
import { queryClient } from "./queryClient";

/** 收到某张表的变化时，要重新取哪些数据（TanStack Query 的 key 前缀） */
export const REFETCH_ON_CHANGE = {
  // 条目变了：日程、池子、搜索结果都要重新取；别处做的动作还会改标签的使用次数、周报（操作记录）
  items: [["items"], ["tags"], ["tag-uses"], ["events"]],
  settings: [["settings"]],
  // 周期事项（v0.2）：倒计时、进日程都看它；这一期完成时条目和它一起变，条目那边照样会推来
  recurring: [["recurring"]],
  // 标签（v0.2）：别处合并了标签，选择器、使用次数、周报的原因都要重新取
  tags: [["tags"], ["tag-uses"], ["events"]],
  // 操作记录（v0.5 2.3）：别处改了说明只改它，开着的操作记录、周报要重新取。别的动作条目那边也会推来
  events: [["events"]],
} as const;

type Watched = keyof typeof REFETCH_ON_CHANGE;
const WATCHED = Object.keys(REFETCH_ON_CHANGE) as Watched[];

/** 一次动作是一个 batch，会连着推来好几条，攒一小会儿只重新取一次 */
const SETTLE_MS = 300;

/**
 * 断开超过这么久，重新连上后把上面这些全部重新取一次，补上断开期间漏掉的通知（电脑睡醒、断网又恢复）。
 * 服务器会把 5 分钟没消息的连接关掉，SDK 马上重连，前后不到一秒，这种不用重新取，不然开着不动也每 5 分钟白取一次。
 */
export const RECONNECT_REFETCH_AFTER_MS = 5_000;

/** 第一次连不上时（比如开机时还没联网），隔多久再试；SDK 只在连上过之后才会自己重连 */
const FIRST_CONNECT_RETRY_MS = [5_000, 15_000, 30_000, 60_000];

/** 断开了多久之后重新连上，要不要把数据全部重新取一次。 */
export function shouldRefetchOnReconnect(
  disconnectedAt: number | null,
  now: number,
): boolean {
  return (
    disconnectedAt !== null &&
    now - disconnectedAt >= RECONNECT_REFETCH_AFTER_MS
  );
}

/**
 * 登录后开始接收推送，返回停止的函数（退出登录、页面卸载时调）。
 * 自己这台设备的写入也会推回来，多取一次，写入后本来就会重新取，同时在取的会合并成一次。
 */
export function startRealtime(): () => void {
  let active = true;
  let pending = new Set<Watched>();
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let disconnectedAt: number | null = null;
  let connectedOnce = false;

  const refetch = (collections: Iterable<Watched>) => {
    for (const collection of collections) {
      for (const queryKey of REFETCH_ON_CHANGE[collection]) {
        // 已经在取的不打断，取完就是新的
        void queryClient.invalidateQueries(
          { queryKey: [...queryKey] },
          { cancelRefetch: false },
        );
      }
    }
  };

  const changed = (collection: Watched) => {
    if (!active) return;
    pending.add(collection);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      const collections = pending;
      pending = new Set();
      refetch(collections);
    }, SETTLE_MS);
  };

  pb.realtime.onDisconnect = () => {
    disconnectedAt ??= Date.now();
  };

  async function connect(attempt: number) {
    try {
      await pb.realtime.subscribe("PB_CONNECT", () => {
        if (!active) return;
        // 一打开就连上时数据刚取过，不用再取；之前连不上、隔了一阵才连上的，期间可能漏了，取一次
        const stale = connectedOnce
          ? shouldRefetchOnReconnect(disconnectedAt, Date.now())
          : attempt > 0;
        if (stale) refetch(WATCHED);
        // 断开又连上时看看网页换没换版本：发布时服务器会重启，开着的页面都会走到这里。
        // 不看断开了多久：页面睡着时（电脑睡眠、iPhone 在后台）断开的，醒来才发现，量出来很短
        if (connectedOnce || attempt > 0) void checkForNewVersion();
        connectedOnce = true;
        disconnectedAt = null;
      });
      for (const collection of WATCHED) {
        // 等待期间可能已经停了（退出登录；开发时 React 会马上卸载再装一次），别给停掉的那次留下监听
        if (!active) return;
        await pb
          .collection(collection)
          .subscribe("*", () => changed(collection));
      }
    } catch {
      if (!active) return;
      // 连不上就过一会儿再试；这期间照样有切回前台时的重新取
      void pb.realtime.unsubscribe();
      const wait =
        FIRST_CONNECT_RETRY_MS[
          Math.min(attempt, FIRST_CONNECT_RETRY_MS.length - 1)
        ];
      retryTimer = setTimeout(() => void connect(attempt + 1), wait);
    }
  }
  void connect(0);

  return () => {
    active = false;
    clearTimeout(settleTimer);
    clearTimeout(retryTimer);
    pb.realtime.onDisconnect = undefined;
    void pb.realtime.unsubscribe();
  };
}
