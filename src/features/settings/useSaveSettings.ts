import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { copy } from "@/copy";
import { requireAuth } from "@/data/auth";
import { pb } from "@/data/client";
import { classifyError } from "@/data/errors";
import {
  fetchSettingRows,
  parseSettings,
  submitSettingChanges,
} from "@/data/settings";
import {
  saveSettings,
  withoutFields,
  type SettingsDraft,
} from "@/domain/settings";
import { reportFailure } from "@/hooks/useSubmit";

/**
 * 设置页的保存。settings 表没有版本号：保存前重新取一次，交给 saveSettings 比对改过的格子
 * （别处改过同一格就拒绝，改的是别的格子就合并），再把变了的几项一次提交。
 * 和别的写入一样以服务器确认为准、成功后等重新拉取完才结束；失败时草稿留着。
 * 返回保存之后的草稿：成功是空的；别处改过的格子去掉（换成最新的值），其余的修改留着；失败原样留着。
 */
export function useSaveSettings() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function save(
    draft: SettingsDraft,
    retry: () => void,
  ): Promise<SettingsDraft> {
    setBusy(true);
    try {
      requireAuth();
      const rows = await fetchSettingRows(pb);
      const result = saveSettings(draft, parseSettings(rows));
      if (!result.ok) {
        toast.warning(
          result.reason === "stale"
            ? copy.settings.stale
            : copy.settings.invalid,
        );
        await queryClient.invalidateQueries();
        return result.reason === "stale"
          ? withoutFields(draft, result.fields)
          : draft;
      }
      await submitSettingChanges(pb, rows, result.changes);
      // 日界线、上限、阈值都从设置来，全部重新拉取，马上按新的算
      await queryClient.invalidateQueries();
      toast.success(copy.settings.saved);
      return {};
    } catch (error) {
      const failure = classifyError(error);
      reportFailure(failure, retry);
      if (failure.kind === "auth") pb.authStore.clear();
      return draft;
    } finally {
      setBusy(false);
    }
  }

  return { save, busy };
}
