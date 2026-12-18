import { usePoolItems, useRecurring } from "@/data/queries";
import type { Screen } from "@/features/home/views";
import { Page, StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import { BoardDnd } from "@/features/drag/BoardDnd";
import { useBoardColumns } from "@/features/pools/useBoardColumns";
import { weekDays } from "@/features/today/week";
import { useRestoredWindowScroll } from "@/hooks/useRestoredScroll";
import { BoardPreview } from "./BoardPreview";
import type { Design } from "@/lib/theme";
import "./styles.css";
import type { TaskContext } from "@/features/appearance/QuietTask";
import { daySections, poolSections, type Board, type View } from "./model";
import { Panorama } from "./Panorama";

interface Props extends TaskContext {
  style: Design;
  view: View;
  wide: boolean;
  go: (s: Screen) => void;
  openPool: Board["openPool"];
}

export function OverviewBoard(props: Props) {
  const { today, settings, items, view, style } = props;
  const poolQuery = usePoolItems(),
    recurringQuery = useRecurring();
  const layout = useBoardColumns();
  const pooled = poolQuery.data ?? [],
    recurring = recurringQuery.data ?? [];
  const pools = poolSections(layout, settings, pooled, recurring);
  const days = daySections(
    weekDays(today).slice(0, view === "combo" ? 2 : 7),
    today,
    settings,
    items,
  );
  const board: Board = {
    ...props,
    pooled,
    recurring,
    pools,
    days,
  };
  const ready = view === "week" || !!(poolQuery.data && recurringQuery.data);
  useRestoredWindowScroll(
    props.wide
      ? "wide:" + style + ":" + view + ":desk"
      : "phone:" + style + ":" + view,
    ready,
  );
  if (!ready) {
    const failed = poolQuery.isError || recurringQuery.isError;
    return (
      <Page>
        <StatusMessage
          text={failed ? copy.pools.loadFailed : copy.common.loading}
          onRetry={
            failed
              ? () => {
                  void poolQuery.refetch();
                  void recurringQuery.refetch();
                }
              : undefined
          }
        />
      </Page>
    );
  }
  return (
    <main className={props.wide ? "panorama" : "phone-board"} data-view={view}>
      <BoardDnd
        today={today}
        settings={settings}
        scheduleItems={items}
        withinList={!props.wide}
        preview={<BoardPreview />}
      >
        <Panorama board={board} />
      </BoardDnd>
    </main>
  );
}
