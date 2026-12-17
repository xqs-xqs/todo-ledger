import { StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import type { useActiveItems } from "@/data/queries";
import type { Settings } from "@/domain/types";
import type { Screen } from "@/features/home/views";
import type { Design } from "@/lib/theme";
import { PoolPage } from "@/features/pools/PoolPage";
import { isPoolTabOrNull, type PoolTab } from "@/features/pools/poolTab";
import { useRestoredState } from "@/hooks/useRestoredState";
import { Frame } from "./Frame";
import { OverviewBoard } from "@/features/boards/OverviewBoard";
import type { View } from "@/features/boards/model";
import { WeeklyPage } from "@/features/weekly/WeeklyPage";
import { QuietDay } from "./QuietDay";

interface Props {
  design: Design;
  page: "today" | View | "weekly";
  onBack: () => void;
  onPoolChange: (pool: PoolTab) => void;
  today: string;
  date: string;
  onDayChange: (d: string) => void;
  wide: boolean;
  go: (screen: Screen) => void;
  settings: Settings;
  query: ReturnType<typeof useActiveItems>;
}

export function ThemedHome({
  design,
  page,
  today,
  date,
  onDayChange,
  wide,
  go,
  onPoolChange,
  onBack,
  settings,
  query,
}: Props) {
  const items = query.data;
  const [single, setSingle] = useRestoredState<PoolTab | null>(
    "pool-page",
    null,
    isPoolTabOrNull,
  );
  const openPool = (tab: PoolTab) => {
    onPoolChange(tab);
    setSingle(tab);
  };
  function navigate(next: Screen) {
    if (next === "pools") setSingle(null);
    go(next);
  }
  function content() {
    if (page === "weekly")
      return <WeeklyPage settings={settings} today={today} onBack={onBack} />;
    if (page === "pools" && single) {
      return (
        <PoolPage
          nav={null}
          settings={settings}
          today={today}
          tab={single}
          scheduleItems={items}
          onBack={() => setSingle(null)}
          embedded
        />
      );
    }
    if (!items)
      return query.isPending ? (
        <StatusMessage text={copy.common.loading} />
      ) : (
        <StatusMessage
          text={copy.today.loadFailed}
          onRetry={() => void query.refetch()}
        />
      );
    if (page === "today")
      return (
        <QuietDay
          {...{ design, today, items, settings, date, onDayChange, wide }}
          review={() => go("review")}
        />
      );
    return (
      <OverviewBoard
        key={page}
        view={page}
        style={design}
        {...{ wide, today, items, settings, go, openPool }}
      />
    );
  }
  return (
    <Frame
      {...{ page, wide, today, items, settings }}
      go={navigate}
      targetDate={date}
    >
      {content()}
    </Frame>
  );
}
