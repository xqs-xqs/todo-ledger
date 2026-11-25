// 写入的统一做法：
// - 离线时（v0.2 M41，src/data/offline.ts）busy 一直是 true：修改的按钮都跟着它置灰，离线只能看。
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
import { useOffline } from "@/data/offline";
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

export function useSubmit() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const offline = useOffline();

  /** 提交一组写入，成功返回 true。 */
  function submit(writes: Writes, options: SubmitOptions = {}) {
    return submitAll([writes], options);
  }

  /** 排顺序（只改 rank）：整列重新编号时可能超过 batch 的上限，分几批依次提交。 */
  function reorder(
    updates: readonly ItemUpdate[],
    options: SubmitOptions = {},
  ) {
    return submitAll(reorderBatches(updates), options);
  }

  /** 依次提交几批写入，全部成功后才重新拉取；某一批失败就停下，按失败的分类提示。 */
  async function submitAll(
    batches: readonly Writes[],
    options: SubmitOptions,
  ): Promise<boolean> {
    setBusy(true);
    try {
      try {
        requireAuth();
        for (const writes of batches) await submitWrites(pb, writes);
      } catch (error) {
        const failure = classifyError(error);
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
          return false;
        }
      }
      await queryClient.invalidateQueries();
      return true;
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

  return { submit, reorder, run, busy: busy || offline };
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
