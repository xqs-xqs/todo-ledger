// 写入的统一做法：
// - 离线时（v0.2 M41，src/data/offline.ts）busy 一直是 true：修改的按钮都跟着它置灰，离线只能看。
// - 新增（add，v0.2 M42）例外：离线时、或者提交时没连上，先存进本机的待传队列（src/data/outbox.ts），
//   连上后自动补传。新增的按钮看 submitting（只算正在提交），离线时照样能点。
// - 以服务器确认为准，不先改界面；提交期间 busy 为 true，成功后等重新拉取完才结束，免得界面闪回旧状态。
// - 失败时不清空用户的输入（由调用方决定什么时候清），按 classifyError 的分类提示：
//   没连上和未知错误可以重试；别处改过、那天满了、池子满了会先刷新数据。
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { copy } from "@/copy";
import { requireAuth } from "@/data/auth";
import { pb } from "@/data/client";
import { classifyError, type Failure } from "@/data/errors";
import { markOffline, useOffline } from "@/data/offline";
import { canQueue, outbox } from "@/data/outbox";
import { reorderBatches, submitWrites, type Writes } from "@/data/writes";
import type {
  ActionResult,
  ItemUpdate,
  NewTag,
  RejectReason,
} from "@/domain/types";

export interface SubmitOptions {
  /** 没连上或未知错误时，提示里给一个“重试”按钮 */
  retry?: () => void;
}

export interface RunOptions extends SubmitOptions {
  /** 当场新建的标签，和动作放在同一次提交里 */
  tags?: readonly NewTag[];
}

/** 新增的结果：存上了、进了待传队列、没成（被规则拒绝或提交失败，输入要留着） */
export type AddOutcome = "saved" | "queued" | false;

export function useSubmit() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const offline = useOffline();

  /** 提交一组写入，成功返回 true。 */
  async function submit(writes: Writes, options: SubmitOptions = {}) {
    return (await submitAll([writes], options)) === "saved";
  }

  /**
   * 新增一条（新建任务、往池子里加）：离线时直接进待传队列；在线提交时没连上，也进队列，并算作离线。
   * 只有单纯新建的能进队列（池满时一进一出要改已有条目，离线做不了，按普通写入处理）。
   */
  async function add(
    result: ActionResult,
    options: SubmitOptions = {},
  ): Promise<AddOutcome> {
    if (!result.ok) return (await run(result)) && "saved";
    const writes: Writes = { ...result, tags: [] };
    if (!canQueue(writes)) return (await submit(writes, options)) && "saved";
    if (offline) return queue(writes);
    const outcome = await submitAll([writes], options, () => {
      markOffline();
      return queue(writes);
    });
    return outcome === "failed" ? false : outcome;
  }

  function queue(writes: Writes): "queued" {
    outbox.add(writes, Date.now());
    toast.info(copy.outbox.queued);
    return "queued";
  }

  /** 排顺序（只改 rank）：整列重新编号时可能超过 batch 的上限，分几批依次提交。 */
  async function reorder(
    updates: readonly ItemUpdate[],
    options: SubmitOptions = {},
  ) {
    return (await submitAll(reorderBatches(updates), options)) === "saved";
  }

  /**
   * 依次提交几批写入，全部成功后才重新拉取；某一批失败就停下，按失败的分类提示。
   * 给了 onNetwork 的，没连上时不提示，交给它（新增进待传队列）。
   */
  async function submitAll(
    batches: readonly Writes[],
    options: SubmitOptions,
    onNetwork?: () => "queued",
  ): Promise<"saved" | "queued" | "failed"> {
    setBusy(true);
    try {
      try {
        requireAuth();
        for (const writes of batches) await submitWrites(pb, writes);
      } catch (error) {
        const failure = classifyError(error);
        if (failure.kind === "network" && onNetwork) return onNetwork();
        if (failure.kind !== "already_saved") {
          reportFailure(failure, options.retry);
          if (failure.kind === "auth") pb.authStore.clear();
          if (
            failure.kind === "stale" ||
            failure.kind === "day_full" ||
            failure.kind === "pool_full" ||
            failure.kind === "recurring_active"
          ) {
            await queryClient.invalidateQueries();
          }
          return "failed";
        }
      }
      await queryClient.invalidateQueries();
      return "saved";
    } finally {
      setBusy(false);
    }
  }

  /** 先看 domain 的结果：被规则拒绝就提示原因，否则提交。 */
  async function run(
    result: ActionResult,
    options: RunOptions = {},
  ): Promise<boolean> {
    if (!result.ok) {
      reportRejection(result.reason);
      // 条目状态不对，多半是别处已经处理过，刷新一下
      if (result.reason === "wrong_state") {
        await queryClient.invalidateQueries();
      }
      return false;
    }
    return submit({ ...result, tags: options.tags ?? [] }, options);
  }

  return {
    submit,
    reorder,
    run,
    add,
    busy: busy || offline,
    /** 正在提交（不算离线）：新增的按钮看它，离线时照样能加 */
    submitting: busy,
  };
}

/** 按失败的分类提示；没连上和未知错误给一个“重试”。设置页的保存也用它。 */
export function reportFailure(failure: Failure, retry?: () => void) {
  const action = retry && { label: copy.errors.retry, onClick: retry };
  switch (failure.kind) {
    case "network":
      toast.error(copy.errors.network, { action });
      return;
    case "unknown":
      toast.error(copy.errors.unknown(failure.message), { action });
      return;
    case "stale":
      toast.warning(copy.errors.stale);
      return;
    case "day_full":
      toast.warning(copy.rejections.day_full);
      return;
    case "pool_full":
      toast.warning(copy.rejections.pool_full);
      return;
    case "recurring_active":
      toast.warning(copy.errors.recurringActive);
      return;
    case "auth":
      toast.warning(copy.errors.authExpired);
      return;
    case "already_saved":
      return;
  }
}

export function reportRejection(reason: RejectReason) {
  toast.warning(copy.rejections[reason]);
}
