// 读取用的 hook。写入走 src/hooks/useSubmit.ts。
// 显示要用的几样经 snapshots.withSnapshot 读：取到了存一份快照，没连上时用快照、进入离线只读（v0.2 M41）。
import {
  keepPreviousData,
  queryOptions,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";

import type { DateString } from "../domain/dates";
import { heatmapRange } from "../domain/heatmap";
import { reportFetchRange } from "../domain/weekly";
import { onMinuteTick } from "../lib/desktop";
import { refreshAuth, requireAuth } from "./auth";
import { pb } from "./client";
import { fetchActionsByItem } from "./deletion";
import { fetchHeatmapData } from "./heatmap";
import { fetchItemHistory } from "./history";
import { fetchActiveItems, fetchPoolItems } from "./items";
import { fetchPastDay } from "./pastDay";
import { fetchRecurring } from "./recurring";
import { searchItems } from "./search";
import { fetchSettings } from "./settings";
import { snapshots } from "./snapshot";
import { fetchTagUses, fetchTags } from "./tags";
import { fetchFirstEventDate, fetchWeekData } from "./weekly";

// Windows 外壳的窗口藏在托盘里时没有“切回前台”，可能一连几天都不重新拉取。
// 外壳每分钟来一次信号（浏览器和手机上没有），借它隔一阵重取一次：
/** 设置：别处改过的提醒时间，几分钟内要用得上 */
const TRAY_SETTINGS_MAX_AGE = 5 * 60_000;
/** 登录：PocketBase 的登录默认 5 天过期，过期了托盘里的提醒会无声无息地停掉 */
const TRAY_AUTH_MAX_AGE = 6 * 60 * 60_000;

const settingsQuery = queryOptions({
  queryKey: ["settings"],
  queryFn: () => {
    requireAuth();
    return snapshots.withSnapshot("settings", () => fetchSettings(pb));
  },
});

const authRefreshQuery = queryOptions({
  queryKey: ["auth-refresh"],
  queryFn: refreshAuth,
  retry: false,
});

export function useSettings() {
  useOnMinuteTick(refetchAgedSettings);
  return useQuery(settingsQuery);
}

/** 打开应用、切回前台时续期登录，半小时内不重复。 */
export function useAuthRefresh() {
  useOnMinuteTick(refreshAgedAuth);
  useQuery({ ...authRefreshQuery, staleTime: 30 * 60_000 });
}

// 上次取到的结果超过期限才真的发请求
const refetchAgedSettings = (queryClient: QueryClient) =>
  queryClient.fetchQuery({
    ...settingsQuery,
    staleTime: TRAY_SETTINGS_MAX_AGE,
  });
const refreshAgedAuth = (queryClient: QueryClient) =>
  queryClient.fetchQuery({ ...authRefreshQuery, staleTime: TRAY_AUTH_MAX_AGE });

/** 外壳每分钟的信号到来时运行 run；失败了不管，下一分钟再试。 */
function useOnMinuteTick(run: (queryClient: QueryClient) => Promise<unknown>) {
  const queryClient = useQueryClient();
  useEffect(
    () => onMinuteTick(() => void run(queryClient).catch(() => {})),
    [queryClient, run],
  );
}

/** 日程里还没处理的任务和今天完成的，见 fetchActiveItems。收尾提醒也用它取最新的。 */
export const activeItemsQuery = (today: DateString) =>
  queryOptions({
    queryKey: ["items", "active", today],
    queryFn: () => {
      requireAuth();
      return snapshots.withSnapshot("active-items", () =>
        fetchActiveItems(pb, today),
      );
    },
  });

export function useActiveItems(today: DateString) {
  return useQuery({
    ...activeItemsQuery(today),
    // 跨过日界线换了查询条件时，先显示旧的，不闪“加载中”
    placeholderData: keepPreviousData,
  });
}

/** 池子里的全部条目的查询（收尾提醒判定前要强制重取一次，所以单独拿出来）。 */
export function poolItemsQuery() {
  return {
    queryKey: ["items", "pooled"],
    queryFn: () => {
      requireAuth();
      return snapshots.withSnapshot("pool-items", () => fetchPoolItems(pb));
    },
  };
}

/** 池子里的全部条目。写入后和别的查询一起重新拉取（useSubmit 让全部查询失效）。 */
export function usePoolItems() {
  return useQuery(poolItemsQuery());
}

/** 全部周期事项（v0.2）：周期事项那一列、进日程、完成那一期都用它。写入后和别的查询一起重新拉取。 */
export function useRecurring() {
  return useQuery({
    queryKey: ["recurring"],
    queryFn: () => {
      requireAuth();
      return snapshots.withSnapshot("recurring", () => fetchRecurring(pb));
    },
  });
}

/** 全局搜索。没有词时不查；换了词先接着显示上一次的结果，不闪“搜索中”。 */
export function useSearch(terms: readonly string[]) {
  return useQuery({
    queryKey: ["items", "search", terms],
    queryFn: () => {
      requireAuth();
      return searchItems(pb, terms);
    },
    enabled: terms.length > 0,
    placeholderData: keepPreviousData,
  });
}

/** 标签和它们的使用记录，标签选择器用来排序。 */
export function useTags() {
  const tags = useQuery({
    queryKey: ["tags"],
    queryFn: () => {
      requireAuth();
      return snapshots.withSnapshot("tags", () => fetchTags(pb));
    },
  });
  const uses = useQuery({
    queryKey: ["tag-uses"],
    queryFn: () => {
      requireAuth();
      return snapshots.withSnapshot("tag-uses", () => fetchTagUses(pb));
    },
  });
  return { tags, uses };
}

/**
 * 周报要的数据（v0.2）：截至 end 的这一周和前四周的操作记录、最早一条记录是哪天。
 * 写入后和别的查询一起重新拉取（useSubmit 让全部查询失效），收尾第 3 步里看到的是刚处理完的。
 * 往前翻时先接着显示上一周，不闪“加载中”。
 */
export function useWeekData(end: DateString) {
  const week = useQuery({
    queryKey: ["events", "week", end],
    queryFn: () => {
      requireAuth();
      // 带上是哪一周：往前翻时先显示的是上一周的，要按它自己的周来算
      return fetchWeekData(pb, reportFetchRange(end)).then((data) => ({
        end,
        ...data,
      }));
    },
    placeholderData: keepPreviousData,
  });
  return { week, first: useFirstEventDate() };
}

/**
 * 完成率热力图要的数据（v0.3 M49）：过去 26 周完成的日程任务、到期没做成的操作记录。
 * 键在 "events" 下面：条目和操作记录的推送、写入后都跟着重新取（realtime.ts、useSubmit）。
 * 跨过日界线、改了周报日换了范围时先接着显示旧的，不闪“加载中”。不存快照，和周报一样。
 */
export function useHeatmapData(today: DateString, reportDay: number) {
  const range = heatmapRange(today, reportDay);
  return useQuery({
    queryKey: ["events", "heatmap", range.from, range.to],
    queryFn: () => {
      requireAuth();
      return fetchHeatmapData(pb, range);
    },
    placeholderData: keepPreviousData,
  });
}

/**
 * 过去某天要的数据（v0.4 2.2）：和那天有关的条目、它们的全部操作记录和编辑历史，交给 domain/pastDay.ts 推算。
 * 键在 "events" 下面：条目和操作记录的推送、写入后都跟着重新取（realtime.ts、useSubmit）。
 * 一天一天往前翻时先接着显示前一天的，不闪“加载中”。不存快照，和周报一样：离线时翻不了。
 */
export function usePastDayData(date: DateString) {
  return useQuery({
    queryKey: ["events", "past-day", date],
    queryFn: () => {
      requireAuth();
      return fetchPastDay(pb, date).then((data) => ({ date, ...data }));
    },
    placeholderData: keepPreviousData,
  });
}

/** 最早一条操作记录是哪天：周报最早能翻到它那一周，今天列表最早能翻到这天（v0.4 2.2）。 */
export function useFirstEventDate() {
  return useQuery({
    queryKey: ["events", "first"],
    queryFn: () => {
      requireAuth();
      return fetchFirstEventDate(pb);
    },
  });
}

/**
 * 几条各自的操作记录的动作（v0.3 M53）：判断能不能删（domain/deletion.ts）。
 * 打开“更多操作”时取那一条的，搜索结果里已放弃的几条一次取；条目的字段看不出处理过没有。
 * 写入后和别的查询一起重新拉取。不存快照：离线时删不了，不用知道。
 */
/** 一条的操作记录（v0.5 2.3）。不存快照：离线时显示“没加载出来”。 */
export function useItemHistory(id: string) {
  return useQuery({
    queryKey: ["events", "history", id],
    queryFn: () => {
      requireAuth();
      return fetchItemHistory(pb, id);
    },
  });
}

export function useItemActions(ids: readonly string[]) {
  return useQuery({
    queryKey: ["events", "actions", ids],
    queryFn: () => {
      requireAuth();
      return fetchActionsByItem(pb, ids);
    },
    enabled: ids.length > 0,
  });
}
