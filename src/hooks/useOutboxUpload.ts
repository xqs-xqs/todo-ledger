// 离线时加的自动补传（v0.2 M42）：登录后（主页挂着时）只要在线、队列里有等着的，就按顺序传上去。
// 打开时、离线回到联网时、离线时又加了一条、点了“重试”时都会走到这里。
// 没连上就算离线（src/data/offline.ts 每 10 秒问一次服务器，连上后回到这里接着传）。
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { copy } from "@/copy";
import { requireAuth } from "@/data/auth";
import { pb } from "@/data/client";
import { classifyError } from "@/data/errors";
import { markOffline, useOffline } from "@/data/offline";
import { OUTBOX_KEY, outbox, useOutbox } from "@/data/outbox";
import { submitWrites } from "@/data/writes";

export function useOutboxUpload() {
  const queryClient = useQueryClient();
  const offline = useOffline();
  const waiting = useOutbox().some((entry) => !entry.failure);
  // 同一个页面里同时只传一轮；传的过程中新加的，那一轮会接着传
  const uploading = useRef(false);
  // 传完一轮再看一次：传的时候点了“重试”的那条，这一轮已经试过了，要再来一轮
  const [round, setRound] = useState(0);

  // 别的标签页改了队列（加了一条、传上了一条）：这里跟着重读
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === OUTBOX_KEY) outbox.reload();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (offline || !waiting || uploading.current) return;
    uploading.current = true;
    void (async () => {
      let again = false;
      try {
        const { uploaded, stoppedBy } = await outbox.upload(async (writes) => {
          requireAuth();
          await submitWrites(pb, writes);
        }, classifyError);
        if (stoppedBy?.kind === "network") markOffline();
        again = stoppedBy === null;
        if (uploaded > 0) {
          await queryClient.invalidateQueries();
          toast.success(copy.outbox.uploaded(uploaded));
        }
      } finally {
        uploading.current = false;
        if (again) setRound((count) => count + 1);
      }
    })();
  }, [offline, waiting, queryClient, round]);
}
