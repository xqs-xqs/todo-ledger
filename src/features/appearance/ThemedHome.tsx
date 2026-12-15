import { StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import type { useActiveItems } from "@/data/queries";
import type { Settings } from "@/domain/types";
import type { Screen } from "@/features/home/views";
import type { Design } from "@/lib/theme";
import { Frame } from "./Frame";
import { QuietDay } from "./QuietDay";

interface Props {
  design: Design;
  page: "today";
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
  settings,
  query,
}: Props) {
  const items = query.data;
  return (
    <Frame {...{ page, wide, go, today, items, settings }} targetDate={date}>
      {items ? (
        <QuietDay
          {...{ design, today, items, settings, date, onDayChange, go }}
          review={() => go("review")}
        />
      ) : query.isPending ? (
        <StatusMessage text={copy.common.loading} />
      ) : (
        <StatusMessage
          text={copy.today.loadFailed}
          onRetry={() => void query.refetch()}
        />
      )}
    </Frame>
  );
}
