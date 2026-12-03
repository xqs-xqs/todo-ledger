import { useState, type FormEvent, type KeyboardEvent } from "react";

import { StatusMessage } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { copy } from "@/copy";
import { newRecordId } from "@/data/ids";
import { useTags } from "@/data/queries";
import { normalizeTagName, pickTagByName, rankTags } from "@/domain/tags";
import type { EventAction, Tag } from "@/domain/types";
import { cn } from "@/lib/utils";

import {
  addTypedTag,
  canConfirm,
  EMPTY_REASON,
  toggleTag,
  type ReasonDraft,
} from "./reasonDraft";

interface Props {
  /** 给哪个动作交代原因：标签按这个动作下的使用次数排 */
  action: EventAction;
  busy: boolean;
  /** 打开时已经填好的（放回时池满、腾完名额又回到这一步） */
  initial?: ReasonDraft;
  /** 点“确定”：选中的标签、要新建的标签、说明，标签和说明至少一样才能点 */
  onConfirm: (draft: ReasonDraft) => void;
}

/**
 * 按钮默认不折行：整句话的长标签会把对话框撑出横向滚动条（v0.4 用下来存了这样的标签）。
 * 这里让它折成几行、按字断开（英文网址也断），最宽和对话框一样（v0.5 1.3）。
 */
const WRAP =
  "h-auto min-h-8 max-w-full py-1.5 text-left whitespace-normal [overflow-wrap:anywhere]";

const isConfirmKey = (event: KeyboardEvent) =>
  event.key === "Enter" && (event.ctrlKey || event.metaKey);

/**
 * 交代原因（v0.5 2.2）：标签点了是选中、再点取消，能选几个；下面写说明；点“确定”提交。
 * 输入框里打字是筛选，回车（或点“新建「……」”）就选上这个名字的标签，没有就当场新建，不提交。
 * 不预选任何一个，免得顺手点第一个。说明框默认一行，写多了变高；Ctrl / ⌘ + 回车 也是确定。
 */
export function ReasonPicker({
  action,
  busy,
  initial = EMPTY_REASON,
  onConfirm,
}: Props) {
  const { tags, uses } = useTags();
  const [draft, setDraft] = useState(initial);
  const [text, setText] = useState("");
  // 下一个新标签的 id：用掉一个就换一个。已经新建的存在 draft 里，重试时沿用
  const [newId, setNewId] = useState(() => newRecordId());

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

  const query = normalizeTagName(text);
  const ranked = rankTags(tags.data, uses.data, action);
  // 当场新建的排在最前面，和已有的一样能点掉
  const listed: Tag[] = [...draft.creates, ...ranked];
  const shown = query
    ? listed.filter((tag) => tag.name.includes(query))
    : listed;
  const typed = pickTagByName(text, [...tags.data, ...draft.creates], newId);
  const isPicked = (tag: Tag) =>
    draft.picked.some((picked) => picked.id === tag.id);
  const ready = canConfirm(draft) && !busy;

  function addTyped() {
    if (busy) return;
    const next = addTypedTag(draft, text, tags.data ?? [], newId);
    if (next.creates.length > draft.creates.length) setNewId(newRecordId());
    setDraft(next);
    setText("");
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    addTyped();
  }

  function confirm() {
    if (ready) onConfirm(draft);
  }

  return (
    <div className="space-y-3">
      <form onSubmit={handleSubmit}>
        <Input
          aria-label={copy.tags.input}
          placeholder={copy.tags.input}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </form>

      {typed?.create && (
        <Button
          variant="outline"
          className={cn("w-full justify-start", WRAP)}
          disabled={busy}
          onClick={addTyped}
        >
          {copy.tags.create(typed.tag.name)}
        </Button>
      )}

      {listed.length === 0 ? (
        <p className="text-muted-foreground text-sm">{copy.tags.empty}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {shown.map((tag) => (
            <li key={tag.id} className="max-w-full">
              <Button
                variant={isPicked(tag) ? "default" : "secondary"}
                size="sm"
                className={WRAP}
                aria-pressed={isPicked(tag)}
                disabled={busy}
                onClick={() => setDraft((current) => toggleTag(current, tag))}
              >
                {tag.name}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Textarea
        aria-label={copy.tags.note}
        placeholder={copy.tags.note}
        rows={1}
        className="min-h-9"
        value={draft.note}
        disabled={busy}
        onChange={(event) =>
          setDraft((current) => ({ ...current, note: event.target.value }))
        }
        onKeyDown={(event) => {
          if (isConfirmKey(event)) {
            event.preventDefault();
            confirm();
          }
        }}
      />

      <div className="flex items-center justify-end gap-3">
        {!canConfirm(draft) && (
          <p className="text-muted-foreground text-xs">
            {copy.tags.atLeastOne}
          </p>
        )}
        <Button disabled={!ready} onClick={confirm}>
          {copy.tags.confirm}
        </Button>
      </div>
    </div>
  );
}
