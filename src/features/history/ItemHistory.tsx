import { useState } from "react";
import { toast } from "sonner";

import { LinkedText } from "@/components/linked-text";
import { StatusMessage } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { copy } from "@/copy";
import { useItemHistory, useTags } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { canEditNote, type HistoryEvent } from "@/domain/history";
import { useSubmit } from "@/hooks/useSubmit";
import { formatEventChange, formatShortDate } from "@/lib/format";

interface Props {
  /** 哪一条的操作记录 */
  item: string;
  today: DateString;
}

/** 正在改的那条说明：改到一半的字，和开始改时看到的说明（别处改了能看出来） */
interface Editing {
  id: string;
  text: string;
  startNote: string;
}

const isSaveKey = (event: React.KeyboardEvent) =>
  event.key === "Enter" && (event.ctrlKey || event.metaKey);

/**
 * 一条的操作记录（v0.5 2.3）：从新建起的每一次处理，按时间先后。每行写哪天（所属日期）、什么动作、
 * 从哪天挪到哪天（换池写从哪个池子到哪个池子），下面是标签和说明。
 * 要交代原因的那几种能补写、修改说明：就地展开一个说明框，“保存”或 Ctrl / ⌘ + 回车 存，“取消”或 Esc 收起。
 * 存不上时写的字留着；别处刚改过，提示后刷新，框里上面写出别处改成了什么。离线时不能改。
 */
export function ItemHistory({ item, today }: Props) {
  const history = useItemHistory(item);
  const tags = useTags().tags.data;
  const { saveNote, busy } = useSubmit();
  const [editing, setEditing] = useState<Editing | null>(null);
  const text = copy.history;

  if (history.isPending) return <StatusMessage text={copy.common.loading} />;
  if (history.isError) {
    return (
      <StatusMessage
        text={text.loadFailed}
        onRetry={() => void history.refetch()}
      />
    );
  }
  if (history.data.length === 0) {
    return <p className="text-muted-foreground text-sm">{text.empty}</p>;
  }

  const tagNames = new Map(tags?.map((tag) => [tag.id, tag.name]));

  async function save(event: HistoryEvent, note: string) {
    if (await saveNote(event, note)) {
      setEditing(null);
      if (note.trim() !== event.note) toast.success(text.saved);
    }
  }

  return (
    <ol className="max-h-[60vh] space-y-3 overflow-y-auto">
      {history.data.map((event) => {
        const change = formatEventChange(event, today);
        const names = event.tags.flatMap((tag) => {
          const name = tagNames.get(tag);
          return name === undefined ? [] : [name];
        });
        const mine = editing?.id === event.id ? editing : null;
        return (
          <li
            key={event.id}
            className="space-y-1 border-b pb-3 text-sm last:border-b-0 last:pb-0"
          >
            <p>
              <span className="text-muted-foreground">
                {formatShortDate(event.logical_date, today)}
              </span>{" "}
              <span className="font-medium">{text.actions[event.action]}</span>
              {change !== "" && (
                <span className="text-muted-foreground"> · {change}</span>
              )}
            </p>
            {names.length > 0 && (
              <ul className="flex flex-wrap gap-1">
                {names.map((name, index) => (
                  <li
                    key={index}
                    className="bg-secondary text-secondary-foreground rounded-md px-1.5 py-0.5 text-xs break-words [overflow-wrap:anywhere]"
                  >
                    {name}
                  </li>
                ))}
              </ul>
            )}
            {mine ? (
              <form
                className="space-y-2"
                onSubmit={(submit) => {
                  submit.preventDefault();
                  void save(event, mine.text);
                }}
              >
                {event.note !== mine.startNote && (
                  <p className="text-delay-2 text-xs break-words whitespace-pre-wrap">
                    {text.changedElsewhere(event.note)}
                  </p>
                )}
                <Textarea
                  autoFocus
                  aria-label={text.noteLabel}
                  placeholder={copy.tags.note}
                  rows={1}
                  className="min-h-9"
                  value={mine.text}
                  onChange={(change) =>
                    setEditing({ ...mine, text: change.target.value })
                  }
                  onKeyDown={(key) => {
                    if (isSaveKey(key)) {
                      key.preventDefault();
                      void save(event, mine.text);
                    }
                    if (key.key === "Escape") {
                      // 只收起这个框，不关掉外面的对话框
                      key.stopPropagation();
                      setEditing(null);
                    }
                  }}
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(null)}
                  >
                    {text.cancel}
                  </Button>
                  <Button type="submit" size="sm" disabled={busy}>
                    {text.save}
                  </Button>
                </div>
              </form>
            ) : (
              <>
                {event.note !== "" && (
                  <p className="break-words whitespace-pre-wrap">
                    <LinkedText text={event.note} />
                  </p>
                )}
                {canEditNote(event) && (
                  <Button
                    variant="link"
                    size="sm"
                    className="text-muted-foreground h-auto p-0 text-xs"
                    disabled={busy}
                    onClick={() =>
                      setEditing({
                        id: event.id,
                        text: event.note,
                        startNote: event.note,
                      })
                    }
                  >
                    {event.note === "" ? text.addNote : text.editNote}
                  </Button>
                )}
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
