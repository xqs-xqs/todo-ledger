import { copy } from "@/copy";
import { newRecordId } from "@/data/ids";
import { useOffline } from "@/data/offline";
import { MAX_BATCH_REQUESTS } from "@/data/writes";
import { nonEmptyLines } from "@/domain/lines";
import { useRestoredState } from "@/hooks/useRestoredState";
import { hasStrings } from "@/lib/devicePrefs";

type Draft = { text: string; ids: string[] };
function isDraft(value: unknown): value is Draft {
  return (
    hasStrings(value, ["text"]) &&
    "ids" in value &&
    Array.isArray(value.ids) &&
    value.ids.every((id) => typeof id === "string" && /^[a-z0-9]{15}$/.test(id))
  );
}

// 每行会新建条目和记录，各占一次请求。整个清单要能放进同一次原子提交。
export const LINE_LIMIT = Math.floor(MAX_BATCH_REQUESTS / 2);

export function useLineDraft(key: string) {
  const [draft, setDraft] = useRestoredState<Draft>(
    key,
    { text: "", ids: [] },
    isDraft,
  );
  const offline = useOffline();
  const lines = nonEmptyLines(draft.text);
  const warning =
    lines.length > LINE_LIMIT
      ? copy.composer.limitLines(LINE_LIMIT)
      : lines.length > 1 && offline
        ? copy.composer.offlineLines
        : null;
  function setValue(text: string) {
    setDraft({ text, ids: [] });
  }
  // 第一次提交前把 id 写进草稿。没收到响应时可沿用这组 id 重试。
  function prepare(merge = false) {
    const titles = merge ? [draft.text] : lines;
    const ids =
      titles.length === draft.ids.length
        ? draft.ids
        : titles.map(() => newRecordId());
    if (ids !== draft.ids) setDraft({ ...draft, ids });
    return titles.map((title, i) => ({ title, id: ids[i]! }));
  }
  return { value: draft.text, lines, setValue, warning, prepare };
}
