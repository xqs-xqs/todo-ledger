import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Page, StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import { classifyError } from "@/data/errors";
import { useActiveItems, useAuthRefresh, useSettings } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { needsMakeup } from "@/domain/review";
import type { Settings } from "@/domain/types";
import { ReviewPage } from "@/features/review/ReviewPage";
import { TodayPage } from "@/features/today/TodayPage";
import { useLogicalToday } from "@/hooks/useLogicalToday";
import { useReviewReminder } from "@/hooks/useReviewReminder";

/** 登录后的主页。先读设置，日界线和上限都从设置来。 */
export function HomePage() {
  useAuthRefresh();
  const settings = useSettings();

  // 已经取到过设置，后面重取失败（比如托盘里断了一会儿网）就接着用旧的，不把页面换成“加载失败”
  if (settings.data) return <Schedule settings={settings.data} />;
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
 * 日程：跨过日界线后还有没处理的任务，先出补做，补完才显示今天。
 * 晚上的收尾从今天页顶部进去，记的是哪天开始的，跨过日界线自然就退出了。
 */
function Schedule({ settings }: { settings: Settings }) {
  const today = useLogicalToday(settings.day_boundary);
  const query = useActiveItems(today);
  useReviewReminder(settings);
  const [reviewDay, setReviewDay] = useState<DateString | null>(null);
  const items = query.data;
  const makeup = items !== undefined && needsMakeup(items, today);
  useMakeupDoneToast(makeup);

  if (items && makeup) {
    return (
      <ReviewPage
        mode="makeup"
        settings={settings}
        today={today}
        items={items}
      />
    );
  }
  if (items && reviewDay === today) {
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
  return (
    <TodayPage
      settings={settings}
      today={today}
      query={query}
      onStartReview={() => setReviewDay(today)}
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
