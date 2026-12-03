import { Plus, X } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { BoardColumn, ColumnEmpty } from "@/components/board";
import { StatusMessage } from "@/components/page";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { useRecurring } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import type { Item, Settings } from "@/domain/types";
import { useRestoredState } from "@/hooks/useRestoredState";
import { isBoolean } from "@/lib/devicePrefs";

import { NewRecurringForm } from "./NewRecurringForm";
import { RecurringList } from "./RecurringList";

interface Props {
  today: DateString;
  settings: Settings;
  /** 日程里还没处理的任务：这一期在不在日程里 */
  scheduleItems: readonly Item[] | undefined;
}

/**
 * 看板里的“周期事项”一列：列头写在用的有几条（不设上限），“+”展开新建表单，加完就收起（v0.5 1.2）；下面是倒计时。
 * 不能拖着排顺序：它按到期日排。组合视图里能拖进今天、明天，提前安排这一期（v0.5 1.7，draggable）。
 */
export function RecurringColumn({
  today,
  settings,
  scheduleItems,
  scrollKey,
  className,
  style,
  onOpen,
  draggable = false,
}: Props & {
  scrollKey: string;
  className?: string;
  /** 看板格子里排在哪一行 */
  style?: CSSProperties;
  /** 给了的话列头的名字能点，进周期事项自己的一页（v0.5 1.6） */
  onOpen?: () => void;
  /** 能拖进某一天（组合视图，v0.5 1.7） */
  draggable?: boolean;
}) {
  const query = useRecurring();
  const [adding, setAdding] = useRestoredState(
    "adding:recurring",
    false,
    isBoolean,
  );
  const toggleLabel = adding
    ? copy.board.closeAdd
    : copy.board.add(copy.recurring.name);
  const active = query.data?.filter((entry) => !entry.stopped).length;

  return (
    <BoardColumn
      title={copy.recurring.name}
      onOpen={onOpen}
      openLabel={copy.board.page.open(copy.recurring.name)}
      count={active === undefined ? undefined : String(active)}
      className={className}
      style={style}
      scrollKey={scrollKey}
      actions={
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground size-8"
          aria-label={toggleLabel}
          aria-expanded={adding}
          title={toggleLabel}
          onClick={() => setAdding((open) => !open)}
        >
          {adding ? <X /> : <Plus />}
        </Button>
      }
    >
      {adding && (
        <NewRecurringForm
          today={today}
          settings={settings}
          draftKey="draft:recurring:board"
          onAdded={() => setAdding(false)}
        />
      )}
      <RecurringBody
        today={today}
        settings={settings}
        scheduleItems={scheduleItems}
        empty={<ColumnEmpty text={copy.recurring.empty} />}
        draggable={draggable}
      />
    </BoardColumn>
  );
}

/** 手机上池子标签的最后一页：上面是新建表单，下面是倒计时。 */
export function RecurringPage(props: Props) {
  return (
    <>
      <NewRecurringForm
        today={props.today}
        settings={props.settings}
        draftKey="draft:recurring"
      />
      <RecurringBody
        {...props}
        empty={<StatusMessage text={copy.recurring.empty} />}
      />
    </>
  );
}

function RecurringBody({
  empty,
  ...props
}: Props & { empty: ReactNode; draggable?: boolean }) {
  const query = useRecurring();
  if (!query.data) {
    return query.isError ? (
      <StatusMessage
        text={copy.recurring.loadFailed}
        onRetry={() => void query.refetch()}
      />
    ) : (
      <StatusMessage text={copy.common.loading} />
    );
  }
  return <RecurringList {...props} recurring={query.data} empty={empty} />;
}
