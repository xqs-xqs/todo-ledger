import type { ReactNode } from "react";

import { PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import { usePoolItems } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { reviewRemaining } from "@/domain/review";
import { countOnDay } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import { formatLongDate } from "@/lib/format";

interface Props {
  /** 宽屏上和标题排成一行的视图切换 */
  nav?: ReactNode;
  settings: Settings;
  today: DateString;
  /** 日程里的任务；还没取到时不显示收尾入口 */
  items: readonly Item[] | undefined;
  onStartReview: () => void;
}

/**
 * 日程相关页面的标题：今天的日期、今天已排几条，右边是收尾的入口，
 * 写着还剩几条（今天没处理的任务，加上事项池里放太久的）。离线时不能点。
 */
export function ScheduleHeader({
  nav,
  settings,
  today,
  items,
  onStartReview,
}: Props) {
  const pooled = usePoolItems().data ?? [];
  // 离线时不能收尾（v0.2）：收尾全是修改
  const offline = useOffline();
  return (
    <PageHeader
      nav={nav}
      title={formatLongDate(today)}
      subtitle={copy.today.quota(
        countOnDay(items ?? [], today),
        settings.daily_limit,
      )}
      actions={
        items && (
          <Button
            variant="outline"
            size="sm"
            disabled={offline}
            onClick={onStartReview}
          >
            {copy.today.startReview(
              reviewRemaining(items, pooled, today, settings),
            )}
          </Button>
        )
      }
    />
  );
}
