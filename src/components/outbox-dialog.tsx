// 离线时加的、还没传上的几条（v0.2 M42，队列在 src/data/outbox.ts）。
// 等着的连上后自动上传；被服务器拦下的（那天满了、池子满了）写着原因，腾出名额后“重试”，或者“丢弃”后重新加。
// 丢弃要点两次：里面是还没存上的输入，丢了就没了。
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import {
  entryItem,
  outbox,
  useOutbox,
  type OutboxEntry,
  type OutboxFailure,
} from "@/data/outbox";
import type { NewItem } from "@/domain/types";
import { formatClock, formatShortDate } from "@/lib/format";

export function OutboxDialog({ onClose }: { onClose: () => void }) {
  const entries = useOutbox();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{copy.outbox.dialogTitle}</DialogTitle>
          <DialogDescription>{copy.outbox.dialogHint}</DialogDescription>
        </DialogHeader>
        <ul className="max-h-[60dvh] space-y-2 overflow-y-auto">
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function Entry({ entry }: { entry: OutboxEntry }) {
  const offline = useOffline();
  const [confirming, setConfirming] = useState(false);
  const item = entryItem(entry);
  const { failure } = entry;
  return (
    <li className="space-y-1 rounded-xl border p-3">
      <p className="break-words whitespace-pre-wrap">{item.title}</p>
      <p className="text-muted-foreground text-xs">
        {[
          where(item),
          copy.outbox.addedAt(formatClock(entry.addedAt, new Date())),
        ].join(copy.task.separator)}
      </p>
      <p
        className={
          failure ? "text-destructive text-sm" : "text-muted-foreground text-sm"
        }
      >
        {failure ? reason(failure, item) : copy.outbox.waitingTag}
      </p>
      <div className="flex justify-end gap-2">
        {failure && (
          <Button
            size="sm"
            variant="secondary"
            disabled={offline}
            onClick={() => outbox.setFailure(entry.id, undefined)}
          >
            {copy.outbox.retry}
          </Button>
        )}
        <Button
          size="sm"
          variant={confirming ? "destructive" : "ghost"}
          onClick={() =>
            confirming ? outbox.remove(entry.id) : setConfirming(true)
          }
        >
          {confirming ? copy.outbox.discardConfirm : copy.outbox.discard}
        </Button>
      </div>
    </li>
  );
}

/** 加到了哪儿：日程里的写哪天，池子里的写哪个池子。 */
function where(item: NewItem): string {
  return item.planned_date
    ? shortDate(item.planned_date)
    : copy.pools.names[item.pool];
}

function reason(failure: OutboxFailure, item: NewItem): string {
  switch (failure.kind) {
    case "day_full":
      return copy.outbox.reasons.day_full(shortDate(item.planned_date));
    case "pool_full":
      return copy.outbox.reasons.pool_full(copy.pools.names[item.pool]);
    case "unknown":
      return copy.outbox.reasons.unknown(failure.message);
  }
}

/** 这里拿不到设置里的日界线，不知道“今天”是哪年：日期一律不带年份，离线时加的多半是近几天的 */
const shortDate = (date: string) => formatShortDate(date, date);
