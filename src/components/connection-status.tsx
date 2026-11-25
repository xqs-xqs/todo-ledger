// 标题下面的一行连接状态（v0.2）：离线时写“离线 · 数据截至 xx:xx”，说明看到的是本机存的快照、不能修改。
import { WifiOff } from "lucide-react";

import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import { snapshots } from "@/data/snapshot";
import { formatClock } from "@/lib/format";

export function ConnectionStatus() {
  const offline = useOffline();
  if (!offline) return null;
  const since = snapshots.shownSince();
  return (
    <p
      role="status"
      className="text-delay-2 flex items-center gap-1.5 text-sm"
      title={copy.offline.readOnly}
    >
      <WifiOff className="size-3.5 shrink-0" aria-hidden />
      {since === null
        ? copy.offline.label
        : copy.offline.badge(formatClock(since, new Date()))}
    </p>
  );
}
