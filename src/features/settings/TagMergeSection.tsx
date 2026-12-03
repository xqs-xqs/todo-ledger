import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { StatusMessage } from "@/components/page";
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
import { requireAuth } from "@/data/auth";
import { pb } from "@/data/client";
import { classifyError } from "@/data/errors";
import { useTags } from "@/data/queries";
import { mergeTags, restoreTag } from "@/data/tags";
import {
  activeTags,
  mergeBlocker,
  mergedTags,
  tagUseCounts,
} from "@/domain/tags";
import type { Tag } from "@/domain/types";
import { reportFailure } from "@/hooks/useSubmit";

import { TagToNoteDialog } from "./TagToNoteDialog";

/**
 * 设置页里“标签”那一块的内容（v0.2，M40）：列出没被合并的标签和各自用过几次，点“合并到…”选一个并进去，
 * 点“转成说明”（v0.5 2.5）把一整句话的标签挪进记录的说明（TagToNoteDialog）。
 * 不经过设置页的“保存”：点了确定就提交，服务器在一个事务里改完（pb_hooks/tags.pb.js）。
 * 改过去的历史记录改不回，所以选好目标后还要再点一次确定。
 * 下面列出已合并的，能恢复成独立的（以后要单独用这个名字时），点了马上生效：恢复不碰历史记录，想反悔再合并一次。
 * 离线时都不能点。
 */
export function TagMergeSection() {
  const { tags, uses } = useTags();
  const [merging, setMerging] = useState<Tag | null>(null);
  const [converting, setConverting] = useState<Tag | null>(null);
  const offline = useOffline();
  const { merge: text } = copy.tags;

  if (tags.isPending || uses.isPending) {
    return <StatusMessage text={copy.common.loading} />;
  }
  if (tags.isError || uses.isError) {
    return (
      <StatusMessage
        text={copy.tags.loadFailed}
        onRetry={() => void Promise.all([tags.refetch(), uses.refetch()])}
      />
    );
  }
  {
    const counts = tagUseCounts(uses.data);
    const countOf = (tag: Tag) => counts.get(tag.id) ?? 0;
    // 用得多的在前：要合并的多半是用得少的那个，放在下面
    const listed = activeTags(tags.data).sort(
      (a, b) =>
        countOf(b) - countOf(a) || a.name.localeCompare(b.name, "zh-CN"),
    );
    return (
      <>
        <p className="text-muted-foreground text-xs">{text.hint}</p>
        {listed.length === 0 ? (
          <p className="text-muted-foreground text-sm">{copy.tags.empty}</p>
        ) : (
          <ul className="space-y-1">
            {listed.map((tag) => (
              <li
                key={tag.id}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span className="min-w-0">
                  <span className="block truncate">{tag.name}</span>
                  <span className="text-muted-foreground block text-xs tabular-nums">
                    {text.uses(countOf(tag))}
                  </span>
                </span>
                <span className="flex shrink-0 items-center">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={offline}
                    onClick={() => setMerging(tag)}
                  >
                    {text.button}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={offline}
                    onClick={() => setConverting(tag)}
                  >
                    {copy.tags.toNote.button}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <MergedList merged={mergedTags(tags.data)} />
        {merging && (
          <MergeDialog
            from={merging}
            targets={listed.filter((tag) => tag.id !== merging.id)}
            uses={countOf(merging)}
            onClose={() => setMerging(null)}
          />
        )}
        {converting && (
          <TagToNoteDialog
            tag={converting}
            tags={tags.data}
            uses={countOf(converting)}
            onClose={() => setConverting(null)}
          />
        )}
      </>
    );
  }
}

/** 已合并的标签，各带一个“恢复”。没有就不显示这一块。 */
function MergedList({
  merged,
}: {
  merged: readonly { tag: Tag; into: Tag }[];
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const offline = useOffline();
  const { merged: text } = copy.tags.merge;
  if (merged.length === 0) return null;

  async function restore(tag: Tag, into: Tag) {
    setBusy(tag.id);
    try {
      requireAuth();
      await restoreTag(pb, tag.id);
      await queryClient.invalidateQueries();
      toast.success(text.restored(tag.name, into.name));
    } catch (error) {
      const failure = classifyError(error);
      reportFailure(failure, () => void restore(tag, into));
      if (failure.kind === "auth") pb.authStore.clear();
      if (failure.kind === "stale") await queryClient.invalidateQueries();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2 border-t pt-3">
      <div className="space-y-0.5">
        <p className="text-sm font-medium">{text.title}</p>
        <p className="text-muted-foreground text-xs">{text.hint}</p>
      </div>
      <ul className="space-y-1">
        {merged.map(({ tag, into }) => (
          <li
            key={tag.id}
            className="flex items-center justify-between gap-3 text-sm"
          >
            <span className="min-w-0 truncate">
              {tag.name}
              <span className="text-muted-foreground ml-1 text-xs">
                {text.into(into.name)}
              </span>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy !== null || offline}
              onClick={() => void restore(tag, into)}
            >
              {text.restore}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MergeDialog({
  from,
  targets,
  uses,
  onClose,
}: {
  from: Tag;
  /** 能并进去的：没被合并的、不是它自己的 */
  targets: readonly Tag[];
  /** from 用过几次 */
  uses: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [into, setInto] = useState<Tag | null>(null);
  const [busy, setBusy] = useState(false);
  const { merge: text } = copy.tags;

  async function merge(target: Tag) {
    const blocker = mergeBlocker(from, target);
    if (blocker) {
      toast.warning(text.rejections[blocker]);
      return;
    }
    setBusy(true);
    try {
      requireAuth();
      const { events } = await mergeTags(pb, from.id, target.id);
      await queryClient.invalidateQueries();
      toast.success(text.done(from.name, target.name, events));
      onClose();
    } catch (error) {
      const failure = classifyError(error);
      reportFailure(failure, () => void merge(target));
      if (failure.kind === "auth") pb.authStore.clear();
      if (failure.kind === "stale") {
        await queryClient.invalidateQueries();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        className="top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="break-words">
            {text.dialogTitle(from.name)}
          </DialogTitle>
          <DialogDescription>
            {text.dialogHint(from.name, uses)}
          </DialogDescription>
        </DialogHeader>
        {targets.length === 0 ? (
          <p className="text-muted-foreground text-sm">{text.noTarget}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {targets.map((tag) => (
              <li key={tag.id}>
                <Button
                  type="button"
                  variant={into?.id === tag.id ? "default" : "secondary"}
                  size="sm"
                  disabled={busy}
                  aria-pressed={into?.id === tag.id}
                  onClick={() => setInto(tag)}
                >
                  {tag.name}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={onClose}
          >
            {text.cancel}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busy || into === null}
            onClick={() => into && void merge(into)}
          >
            {busy
              ? text.merging
              : into
                ? text.confirm(from.name, into.name)
                : text.button}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
