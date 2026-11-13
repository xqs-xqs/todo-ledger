import type { FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { copy } from "@/copy";
import { newRecordId } from "@/data/ids";
import { POOL_FIELDS } from "@/domain/pools";
import type { Item, Pool, Settings } from "@/domain/types";
import { useRestoredState } from "@/hooks/useRestoredState";
import { hasStrings } from "@/lib/devicePrefs";

import { usePoolAdd } from "./usePoolAdd";

interface Props {
  pool: Pool;
  settings: Settings;
  /** 池子里的条目，用来数名额 */
  items: readonly Item[];
  /** 写了一半的内容存在本机的哪个键下：手机上各池共用一份，看板里每列一份 */
  draftKey: string;
}

/** 写了一半的内容，关掉程序再打开还在。提交前就定好的 id 也存着，重试时沿用，服务器不会存出两条 */
const newDraft = () => ({ id: newRecordId(), title: "", note: "", url: "" });
const isDraft = (value: unknown) =>
  hasStrings(value, ["id", "title", "note", "url"]);

/**
 * 往池子里加一条：标题（各池叫法不同）、备注或链接看池子。
 * 切换池子时写到一半的内容留着，只提交新池子有的字段。
 */
export function NewPoolItemForm({ pool, settings, items, draftKey }: Props) {
  const [draft, setDraft] = useRestoredState(draftKey, newDraft, isDraft);
  const { id, title, note, url } = draft;
  const set = (change: Partial<typeof draft>) =>
    setDraft((current) => ({ ...current, ...change }));
  const fields = POOL_FIELDS[pool];
  const { add, busy, dialog } = usePoolAdd({
    settings,
    items,
    onAdded: () => setDraft(newDraft()),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void add({
      id,
      pool,
      title,
      note: fields.note ? note : "",
      url: fields.url ? url : "",
    });
  }

  // 对话框放在表单外面：它里面标签选择器的提交事件会沿着 React 树冒泡到这个表单
  return (
    <>
      <form
        className="bg-card space-y-2 rounded-xl border p-3"
        onSubmit={handleSubmit}
      >
        <Input
          aria-label={copy.pools.titleLabels[pool]}
          placeholder={copy.pools.titleLabels[pool]}
          value={title}
          onChange={(event) => set({ title: event.target.value })}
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
        {fields.url && (
          <Input
            // 不用 type="url"：浏览器会拦下没写 https:// 的网址，domain 会自己补上
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            aria-label={copy.pools.url}
            placeholder={copy.pools.url}
            value={url}
            onChange={(event) => set({ url: event.target.value })}
          />
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={busy}>
            {copy.pools.add}
          </Button>
        </div>
      </form>
      {dialog}
    </>
  );
}
