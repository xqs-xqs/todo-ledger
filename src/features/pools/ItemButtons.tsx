import { CalendarPlus, Ellipsis } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import type { DateString } from "@/domain/dates";
import type { Item, Settings } from "@/domain/types";

import { PoolItemActions } from "./PoolItemActions";
import { ScheduleDialog } from "./ScheduleDialog";

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  /** 池子里的条目：换池时数名额 */
  items: readonly Item[];
  /** 日程里的任务，“安排到”数每天的名额；还没取到时按钮不能点 */
  scheduleItems: readonly Item[] | undefined;
  /** 给了就在“更多操作”里放一个“完成”（灵感没有勾选框） */
  onComplete?: () => void;
}

/** 池子里一条右边的两个按钮：“安排到”和“更多操作”，以及它们打开的对话框。 */
export function ItemButtons({
  item,
  today,
  settings,
  items,
  scheduleItems,
  onComplete,
}: Props) {
  const [actionsOpen, setActionsOpen] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  // 离线时只能看（v0.2）
  const offline = useOffline();

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground -my-1.5"
        aria-label={copy.schedule.button}
        title={copy.schedule.button}
        disabled={!scheduleItems || offline}
        onClick={() => setScheduling(true)}
      >
        <CalendarPlus />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground -my-1.5 -mr-1.5"
        aria-label={copy.pools.more}
        title={copy.pools.more}
        disabled={offline}
        onClick={() => setActionsOpen(true)}
      >
        <Ellipsis />
      </Button>
      {actionsOpen && (
        <PoolItemActions
          item={item}
          today={today}
          settings={settings}
          items={items}
          onComplete={onComplete}
          onClose={() => setActionsOpen(false)}
        />
      )}
      {scheduling && scheduleItems && (
        <ScheduleDialog
          item={item}
          today={today}
          settings={settings}
          scheduleItems={scheduleItems}
          onClose={() => setScheduling(false)}
        />
      )}
    </>
  );
}
