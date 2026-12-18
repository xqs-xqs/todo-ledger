import { ChartColumn, Settings as SettingsIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Page, StatusMessage } from "@/components/page";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { classifyError } from "@/data/errors";
import { useOffline } from "@/data/offline";
import { useActiveItems, useAuthRefresh, useSettings } from "@/data/queries";
import { startRealtime } from "@/data/realtime";
import type { DateString } from "@/domain/dates";
import { needsMakeup } from "@/domain/review";
import type { Settings } from "@/domain/types";
import { PhoneContext } from "@/features/appearance/phone";
import { ThemedHome } from "@/features/appearance/ThemedHome";
import { ComboPage } from "@/features/combo/ComboPage";
import { PoolBoardPage } from "@/features/pools/PoolBoardPage";
import { isPoolTab, type PoolTab } from "@/features/pools/poolTab";
import { PoolsPage } from "@/features/pools/PoolsPage";
import { ReviewPage } from "@/features/review/ReviewPage";
import { SearchButton } from "@/features/search/SearchButton";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { TodayPage } from "@/features/today/TodayPage";
import { WeeklyPage } from "@/features/weekly/WeeklyPage";
import { WeekList } from "@/features/today/WeekList";
import { WeekPage } from "@/features/today/WeekPage";
import { useDevicePref } from "@/hooks/useDevicePref";
import { useLogicalToday } from "@/hooks/useLogicalToday";
import { useOutboxUpload } from "@/hooks/useOutboxUpload";
import { useDeadlineEntry } from "@/hooks/useDeadlineEntry";
import { useRecurringEntry } from "@/hooks/useRecurringEntry";
import { useRestoredState } from "@/hooks/useRestoredState";
import { useReviewReminder } from "@/hooks/useReviewReminder";
import { useAppearance } from "@/hooks/useTheme";
import { useWideWorkspace } from "@/hooks/useWideScreen";
import { isBoolean, isDayOrNull } from "@/lib/devicePrefs";
import type { Appearance } from "@/lib/theme";
import { cn } from "@/lib/utils";

import { availableView, SCHEDULE_MODES, VIEWS, type Screen } from "./views";
import { ViewSwitch } from "./ViewSwitch";

/** 登录后的主页。先读设置，日界线和上限都从设置来。别的设备改了数据，经推送马上重新取。 */
export function HomePage() {
  useAuthRefresh();
  // 离线时加的，连上后自动补传（v0.2 M42）
  useOutboxUpload();
  // 登录着就接收推送：别的设备改了什么，这里一秒左右跟着变；退出登录时这一页卸载，推送跟着停
  useEffect(() => startRealtime(), []);
  const settings = useSettings();
  const appearance = useAppearance();
  const wide = useWideWorkspace(appearance === "original");

  // 已经取到过设置，后面重取失败（比如托盘里断了一会儿网）就接着用旧的，不把页面换成“加载失败”
  if (settings.data)
    return (
      <PhoneContext.Provider value={!wide && appearance !== "original"}>
        <Home settings={settings.data} appearance={appearance} wide={wide} />
      </PhoneContext.Provider>
    );
  if (settings.isPending) {
    return (
      <Page>
        <StatusMessage text={copy.common.loading} />
      </Page>
    );
  }
  const network = classifyError(settings.error).kind === "network";
  return (
    <Page>
      <StatusMessage
        text={network ? copy.home.loadFailedNetwork : copy.home.loadFailed}
        onRetry={() => void settings.refetch()}
      />
    </Page>
  );
}

/**
 * 跨过日界线后还有没处理的任务，先出补做，补完才显示今天和事项池。
 * 晚上的收尾从今天页顶部进去，记的是哪天开始的，跨过日界线自然就退出了。
 * 补做和收尾时不显示视图切换，旁边的全局搜索、周报、设置入口也不显示（补做和收尾优先于设置页、周报页）。
 * 视图按设备记住上次用的。组合只在宽屏上有，窗口变窄时先显示可用视图，记着的不改。
 * 日程里再分今天列表和本周（宽屏是周视图，手机是本周列表），也按设备记住。
 * 关掉程序再打开，停在关之前的页面：晚上的收尾做到一半的接着收尾（还是同一天的话），设置页、周报页、选中的池子也还在。
 * 离线时（v0.2）不出补做、不进收尾，照常显示各个视图（只能看）：补做和收尾全是修改，离线做不了，
 * 拦着反而什么都看不到。连上后该补做的照样出现，收尾做到一半的接着做。
 */
function Home({
  settings,
  appearance,
  wide,
}: {
  settings: Settings;
  appearance: Appearance;
  wide: boolean;
}) {
  const today = useLogicalToday(settings.day_boundary);
  const query = useActiveItems(today);
  useReviewReminder(settings);
  // 周期事项到了提醒日自动进日程
  useRecurringEntry(settings, today, query.data);
  // 池子里设了截止日期的条目到了截止前提前几天自动进日程（v0.3）
  useDeadlineEntry(settings, today, query.data);
  const [picked, setPicked] = useState<DateString | null>(null);
  const [reviewDay, setReviewDay] = useRestoredState<DateString | null>(
    "review-day",
    null,
    isDayOrNull,
  );
  const [savedView, setView] = useDevicePref("view", VIEWS, "schedule");
  const view = availableView(savedView, wide, appearance);
  const [scheduleMode, setScheduleMode] = useDevicePref(
    "schedule-mode",
    SCHEDULE_MODES,
    "today",
  );
  // 设置页：关掉再打开时也停在这里（写了一半的修改由设置页自己存）
  const [settingsOpen, setSettingsOpen] = useRestoredState(
    "settings-open",
    false,
    isBoolean,
  );
  // 周报页（v0.2）：和设置页一样，关掉再打开也停在这里
  const [weeklyOpen, setWeeklyOpen] = useRestoredState(
    "weekly-open",
    false,
    isBoolean,
  );
  // 切到日程再切回来，还停在原来那个池子（手机上按池子分页时）；第一次打开是灵感，打开就能写
  const [pool, setPool] = useRestoredState<PoolTab>("pool", "idea", isPoolTab);
  const items = query.data;
  const makeup = items !== undefined && needsMakeup(items, today);
  useMakeupDoneToast(makeup);
  const offline = useOffline();

  if (items && makeup && !offline) {
    return (
      <ReviewPage
        mode="makeup"
        settings={settings}
        today={today}
        items={items}
      />
    );
  }
  if (items && reviewDay === today && !offline) {
    return (
      <ReviewPage
        mode="evening"
        settings={settings}
        today={today}
        items={items}
        onExit={() => setReviewDay(null)}
      />
    );
  }
  if (settingsOpen) {
    return (
      <SettingsPage settings={settings} onBack={() => setSettingsOpen(false)} />
    );
  }
  if (appearance !== "original") {
    const go = (screen: Screen) => {
      if (screen === "settings") return setSettingsOpen(true);
      if (screen === "review") {
        if (!offline && items) setReviewDay(today);
        return;
      }
      setWeeklyOpen(screen === "weekly");
      if (screen === "weekly") return;
      if (screen === "today" || screen === "week") {
        if (screen === "today") setPicked(null);
        setView("schedule");
        setScheduleMode(screen);
      } else setView(screen);
    };
    return (
      <ThemedHome
        design={appearance}
        page={weeklyOpen ? "weekly" : view === "schedule" ? scheduleMode : view}
        onBack={() => setWeeklyOpen(false)}
        onPoolChange={setPool}
        wide={wide}
        go={go}
        today={today}
        date={picked ?? today}
        onDayChange={(d) => setPicked(d === today ? null : d)}
        settings={settings}
        query={query}
      />
    );
  }
  if (weeklyOpen) {
    return (
      <WeeklyPage
        settings={settings}
        today={today}
        onBack={() => setWeeklyOpen(false)}
      />
    );
  }
  const schedule = view === "schedule";
  // 视图切换，旁边是全局搜索和设置；日程里还有今天 / 本周
  const nav = (
    <div className={cn("flex gap-2", wide && "shrink-0")}>
      <ViewSwitch
        view={view}
        wide={wide}
        onChange={setView}
        className={wide ? "w-64 shrink-0" : "min-w-0 flex-1"}
      />
      {schedule && (
        <Segmented
          options={SCHEDULE_MODES}
          value={scheduleMode}
          labels={copy.scheduleModes}
          onChange={setScheduleMode}
          className={wide ? "w-36" : "min-w-0 flex-1"}
        />
      )}
      <SearchButton
        wide={wide}
        today={today}
        settings={settings}
        scheduleItems={items}
      />
      <Button
        variant="outline"
        size="icon"
        className="text-muted-foreground"
        aria-label={copy.weekly.open}
        title={copy.weekly.open}
        onClick={() => setWeeklyOpen(true)}
      >
        <ChartColumn />
      </Button>
      <Button
        variant="outline"
        size="icon"
        className="text-muted-foreground"
        aria-label={copy.settings.open}
        title={copy.settings.open}
        onClick={() => setSettingsOpen(true)}
      >
        <SettingsIcon />
      </Button>
    </div>
  );
  const startReview = () => setReviewDay(today);
  if (view === "combo") {
    return (
      <ComboPage
        nav={nav}
        settings={settings}
        today={today}
        query={query}
        onStartReview={startReview}
      />
    );
  }
  if (view === "pools") {
    return wide ? (
      <PoolBoardPage
        nav={nav}
        settings={settings}
        today={today}
        scheduleItems={items}
      />
    ) : (
      <PoolsPage
        nav={nav}
        settings={settings}
        today={today}
        scheduleItems={items}
        pool={pool}
        onPoolChange={setPool}
      />
    );
  }
  if (scheduleMode === "week") {
    const Week = wide ? WeekPage : WeekList;
    return (
      <Week
        nav={nav}
        settings={settings}
        today={today}
        query={query}
        onStartReview={startReview}
      />
    );
  }
  return (
    <TodayPage
      nav={nav}
      wide={wide}
      settings={settings}
      today={today}
      query={query}
      onStartReview={startReview}
    />
  );
}

/** 补做关卡消失时说一声，不然页面突然换成今天会让人以为出错了。 */
function useMakeupDoneToast(makeup: boolean) {
  const previous = useRef(makeup);
  useEffect(() => {
    if (previous.current && !makeup) toast.success(copy.review.makeupDone);
    previous.current = makeup;
  }, [makeup]);
}
