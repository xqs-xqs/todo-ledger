import { useState, type FormEvent } from "react";

import { StatusMessage } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import { newRecordId } from "@/data/ids";
import { useTags } from "@/data/queries";
import { normalizeTagName, pickTagByName, rankTags } from "@/domain/tags";
import type { EventAction, NewTag, Tag } from "@/domain/types";
import { cn } from "@/lib/utils";

interface Props {
  /** 给哪个动作选标签：列表按这个动作下的使用次数排 */
  action: EventAction;
  busy: boolean;
  /** 选中就提交，不用再点确定。新建的标签由 create 带出，和动作一起提交 */
  onPick: (tag: Tag, create: NewTag | null) => void;
}

/**
 * 按钮默认不折行：整句话的长标签会把对话框撑出横向滚动条（v0.4 用下来存了这样的标签）。
 * 这里让它折成几行、按字断开（英文网址也断），最宽和对话框一样（v0.5 1.3）。
 */
const WRAP =
  "h-auto min-h-8 max-w-full py-1.5 text-left whitespace-normal [overflow-wrap:anywhere]";

/** 标签选择器：可以当场新建，按使用次数排，不预选任何一个。 */
export function TagPicker({ action, busy, onPick }: Props) {
  const { tags, uses } = useTags();
  const [text, setText] = useState("");
  // 新标签的 id 先定好，重试时沿用
  const [newId] = useState(() => newRecordId());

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
  const shown = query
    ? ranked.filter((tag) => tag.name.includes(query))
    : ranked;
  const typed = pickTagByName(text, tags.data, newId);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (typed && !busy) onPick(typed.tag, typed.create);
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
          onClick={() => onPick(typed.tag, typed.create)}
        >
          {copy.tags.create(typed.tag.name)}
        </Button>
      )}

      {tags.data.length === 0 ? (
        <p className="text-muted-foreground text-sm">{copy.tags.empty}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {shown.map((tag) => (
            <li key={tag.id} className="max-w-full">
              <Button
                variant="secondary"
                size="sm"
                className={WRAP}
                disabled={busy}
                onClick={() => onPick(tag, null)}
              >
                {tag.name}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
