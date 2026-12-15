import type { FormEvent } from "react";

import { DueDateField } from "@/components/due-date-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { copy } from "@/copy";
import { newRecordId, unusedId } from "@/data/ids";
import { isAiSource } from "@/domain/links";
import { POOL_FIELDS } from "@/domain/pools";
import type { DateString } from "@/domain/dates";
import type { Item, Pool, Settings } from "@/domain/types";
import { useRestoredState } from "@/hooks/useRestoredState";
import { hasStrings } from "@/lib/devicePrefs";

import { LinkField } from "./LinkField";
import { SourcePicker } from "./SourcePicker";
import { usePoolAdd } from "./usePoolAdd";

interface Props {
  pool: Pool;
  settings: Settings;
  /** 池子里的条目，用来数名额 */
  items: readonly Item[];
  /** 写了一半的内容存在本机的哪个键下：手机上各池共用一份，看板里每列一份 */
  draftKey: string;
  /** 截止日期最早能选哪天 */
  today: DateString;
  /** 加好了（存上、或者进了待传队列）：看板里的添加框收起来（v0.5 1.2） */
  onAdded?: () => void;
  seededTitle?: string;
  onSeedChange?: (text: string) => void;
}

/**
 * 写了一半的内容，关掉程序再打开还在。提交前就定好的 id 也存着，重试时沿用，服务器不会存出两条。
 * source（待看回答选的 AI，v0.3）、due（截止日期，v0.3）是后加的：以前存的草稿没有它们，当作不选、不设。
 */
interface Draft {
  id: string;
  title: string;
  note: string;
  url: string;
  source?: string;
  due?: string;
}
const newDraft = (): Draft => ({
  id: newRecordId(),
  title: "",
  note: "",
  url: "",
  source: "",
  due: "",
});
const isDraft = (value: unknown): value is Draft =>
  hasStrings(value, ["id", "title", "note", "url"]);

/**
 * 往池子里加一条：标题（各池叫法不同）、备注或链接看池子。待看视频、待看文章的链接框在最上面，
 * 能粘整段分享文字；待看回答能选是哪个 AI 的回答（v0.3 M25）。
 * v0.5 1.4 起别的池子（灵感除外）也有链接框，放在备注下面，同样能粘分享文字。截止日期可以不设（v0.3 M47），
 * 设在提前几天之内的，加进去后马上自动进日程（M48）。
 * 切换池子时写到一半的内容留着，只提交新池子有的字段。
 */
export function NewPoolItemForm({
  pool,
  settings,
  items,
  draftKey,
  today,
  onAdded,
  seededTitle,
  onSeedChange,
}: Props) {
  const [draft, setDraft] = useRestoredState(draftKey, newDraft, isDraft);
  const { id, note, url } = draft;
  const title = seededTitle ?? draft.title;
  const source = isAiSource(draft.source) ? draft.source : "";
  // 存着的截止日期已经过了（草稿放了好几天）就当作不设
  const due = draft.due !== undefined && draft.due >= today ? draft.due : "";
  const set = (change: Partial<typeof draft>) =>
    setDraft((current) => ({ ...current, ...change }));
  const fields = POOL_FIELDS[pool];
  // 待看视频、待看文章主要就是贴链接，链接框放最上面；别的池子的放在备注下面（v0.5 1.4）
  const linkFirst = fields.share && !fields.note;
  const { add, busy, dialog } = usePoolAdd({
    settings,
    items,
    onAdded: () => {
      setDraft(newDraft());
      onAdded?.();
    },
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // 旧草稿的 id 已经被存上的那条用了：换新的，存回草稿，重试时沿用
    const submitId = unusedId(id, items);
    if (submitId !== id) set({ id: submitId });
    void add({
      id: submitId,
      pool,
      title,
      note: fields.note ? note : "",
      url: fields.url ? url : "",
      source: fields.source ? source : "",
      due,
    });
  }

  // 能粘分享文字的链接框放在最上面：先粘，描述跟着预填（还空着才填，写了的不盖）
  const linkField = (
    <LinkField
      share={fields.share}
      label={linkFirst ? copy.pools.shareUrl : copy.pools.url}
      value={url}
      onChange={(value) => set({ url: value })}
      onShare={({ prefill }) => {
        if (!title.trim() && prefill) {
          onSeedChange?.(prefill);
          set({ title: prefill });
        }
      }}
    />
  );

  // 对话框放在表单外面：它里面标签选择器的提交事件会沿着 React 树冒泡到这个表单
  return (
    <>
      <form
        className="bg-card space-y-2 rounded-xl border p-3"
        onSubmit={handleSubmit}
      >
        {linkFirst && linkField}
        <Input
          aria-label={copy.pools.titleLabels[pool]}
          placeholder={copy.pools.titleLabels[pool]}
          value={title}
          onChange={(event) => {
            onSeedChange?.(event.target.value);
            set({ title: event.target.value });
          }}
        />
        {fields.note && (
          <Textarea
            aria-label={copy.pools.noteLabels[pool]}
            placeholder={copy.pools.noteLabels[pool]}
            className="min-h-9"
            rows={1}
            value={note}
            onChange={(event) => set({ note: event.target.value })}
          />
        )}
        {fields.url && !linkFirst && linkField}
        {fields.source && (
          <SourcePicker
            value={source}
            onChange={(value) => set({ source: value })}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DueDateField
            value={due}
            onChange={(value) => set({ due: value })}
            min={today}
          />
          <Button type="submit" className="ml-auto" disabled={busy}>
            {copy.pools.add}
          </Button>
        </div>
      </form>
      {dialog}
    </>
  );
}
