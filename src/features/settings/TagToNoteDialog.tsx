import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import { requireAuth } from "@/data/auth";
import { pb } from "@/data/client";
import { classifyError } from "@/data/errors";
import { newRecordId } from "@/data/ids";
import { convertTagToNote } from "@/data/tags";
import {
  activeTags,
  normalizeTagName,
  pickTagByName,
  toNoteBlocker,
} from "@/domain/tags";
import type { NewTag, Tag } from "@/domain/types";
import { reportFailure } from "@/hooks/useSubmit";

/** 挂上的短标签：选的已有的，或当场新建的（create 和转一起建） */
type Attach = { tag: Tag; create: NewTag | null } | null;

/**
 * 把一个标签转成说明（v0.5 2.5）：可以挂一个短标签，点了已有的选中、再点取消；
 * 输入框里打名字、回车（或点“新建「……」”）选上这个名字的（没有就当场新建，和转一起建）。
 * 按钮上写着挂不挂、挂哪个，点了就提交：转了不能撤回，按钮上写清楚，不再另外确认。
 * 服务器在一个事务里改完（pb_hooks/tags.pb.js）。失败时对话框不关，选的留着。
 */
export function TagToNoteDialog({
  tag,
  tags,
  uses,
  onClose,
}: {
  tag: Tag;
  /** 全部标签，包括被合并了的（输入名字时要找到并进去的那个） */
  tags: readonly Tag[];
  /** 用过几次 */
  uses: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [attach, setAttach] = useState<Attach>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const text = copy.tags.toNote;

  const candidates = activeTags(tags).filter(
    (candidate) => candidate.id !== tag.id,
  );
  const merged = tags.filter((old) => old.merged_into === tag.id);
  const name = normalizeTagName(typed);
  const typedExists = tags.some(
    (candidate) => normalizeTagName(candidate.name) === name,
  );

  function pickTyped() {
    const picked = pickTagByName(typed, tags, newRecordId());
    if (!picked) return;
    const blocker = toNoteBlocker(tag, picked.tag);
    if (blocker) {
      toast.warning(text.rejections[blocker]);
      return;
    }
    setAttach(picked);
    setTyped("");
  }

  async function convert() {
    const blocker = toNoteBlocker(tag, attach?.tag ?? null);
    if (blocker) {
      toast.warning(text.rejections[blocker]);
      return;
    }
    setBusy(true);
    try {
      requireAuth();
      const { events } = await convertTagToNote(pb, tag.id, attach);
      await queryClient.invalidateQueries();
      toast.success(text.done(tag.name, events));
      onClose();
    } catch (error) {
      const failure = classifyError(error);
      reportFailure(failure, () => void convert());
      if (failure.kind === "auth") pb.authStore.clear();
      if (failure.kind === "stale") {
        await queryClient.invalidateQueries();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  // 当场新建的排在最前面
  const listed = attach?.create ? [attach.tag, ...candidates] : candidates;

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        className="top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug break-words">
            {text.dialogTitle(tag.name)}
          </DialogTitle>
          <DialogDescription className="break-words">
            {text.dialogHint(uses)}
            {merged.length > 0 &&
              text.mergedHint(merged.map((old) => `「${old.name}」`).join(""))}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <p className="text-sm font-medium">{text.attach}</p>
          <Input
            aria-label={text.attachInput}
            placeholder={text.attachInput}
            value={typed}
            disabled={busy}
            onChange={(change) => setTyped(change.target.value)}
            onKeyDown={(key) => {
              if (key.key === "Enter" && !key.nativeEvent.isComposing) {
                key.preventDefault();
                pickTyped();
              }
            }}
          />
          {name !== "" && !typedExists && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={pickTyped}
            >
              {copy.tags.create(name)}
            </Button>
          )}
          <ul className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
            {listed.map((candidate) => {
              const picked = attach?.tag.id === candidate.id;
              return (
                <li key={candidate.id} className="max-w-full">
                  <Button
                    type="button"
                    variant={picked ? "default" : "secondary"}
                    size="sm"
                    className="h-auto max-w-full py-1.5 text-left break-words whitespace-normal"
                    disabled={busy}
                    aria-pressed={picked}
                    onClick={() =>
                      setAttach(
                        picked ? null : { tag: candidate, create: null },
                      )
                    }
                  >
                    {candidate.name}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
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
            className="h-auto min-h-9 break-words whitespace-normal"
            disabled={busy}
            onClick={() => void convert()}
          >
            {busy ? text.converting : text.confirm(attach?.tag.name ?? null)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
