// 标题下面的连接状态（v0.2），每一页都有（在 PageHeader 里）：
// - 离线时写“离线 · 数据截至 xx:xx”，说明看到的是本机存的快照、不能修改（M41）。
// - 离线时加的还没传上的，写“N 条等连上后上传”；补传被服务器拦下的，写“N 条没能上传”。点了看是哪几条（M42）。
import { CloudUpload, TriangleAlert, WifiOff } from "lucide-react";
import { useState } from "react";

import { OutboxDialog } from "@/components/outbox-dialog";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import { useOutbox } from "@/data/outbox";
import { snapshots } from "@/data/snapshot";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";

export function ConnectionStatus() {
  const offline = useOffline();
  const entries = useOutbox();
  const [open, setOpen] = useState(false);
  const failed = entries.filter((entry) => entry.failure).length;
  const waiting = entries.length - failed;
  if (!offline && entries.length === 0) return null;
  const since = offline ? snapshots.shownSince() : null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
      {offline && (
        <p
          role="status"
          className="text-delay-2 flex items-center gap-1.5"
          title={copy.offline.readOnly}
        >
          <WifiOff className="size-3.5 shrink-0" aria-hidden />
          {since === null
            ? copy.offline.label
            : copy.offline.badge(formatClock(since, new Date()))}
        </p>
      )}
      {entries.length > 0 && (
        <button
          type="button"
          className={cn(
            "flex items-center gap-1.5 underline-offset-2 hover:underline",
            failed > 0 ? "text-destructive" : "text-muted-foreground",
          )}
          onClick={() => setOpen(true)}
        >
          {failed > 0 ? (
            <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
          ) : (
            <CloudUpload className="size-3.5 shrink-0" aria-hidden />
          )}
          {[
            failed > 0 && copy.outbox.failed(failed),
            waiting > 0 && copy.outbox.waiting(waiting),
          ]
            .filter(Boolean)
            .join(copy.task.separator)}
        </button>
      )}
      {open && <OutboxDialog onClose={() => setOpen(false)} />}
    </div>
  );
}
