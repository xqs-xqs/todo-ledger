import { isAiSource, type AiSource } from "@/domain/links";
import type { ItemEdit } from "@/domain/pools";
import type { Item, Pool } from "@/domain/types";

export interface EditValues {
  title: string;
  note: string;
  url: string;
  /** 自己选的来源（待看回答选是哪个 AI 的，v0.3），空的是不选 */
  platform: AiSource | "";
  /** 截止日期（v0.3），空的是不设 */
  due_date: string;
  /** 进度（v0.4）：输入框里的字，空的是 0（目标数空着是不设进度） */
  target_count: string;
  done_count: string;
  pool: Pool;
}

/** 编辑开始时的内容。存着的来源只认 AI 的三个（domain 的 sourceOf 也只认这三个） */
export function editValues(item: Item): EditValues {
  return {
    title: item.title,
    note: item.note,
    url: item.url,
    platform: isAiSource(item.platform) ? item.platform : "",
    due_date: item.due_date,
    target_count: item.target_count === 0 ? "" : String(item.target_count),
    done_count: item.target_count === 0 ? "" : String(item.done_count),
    pool: item.pool,
  };
}

/** 输入框里的数：空的是 0，别的照字面换（“2.5”“-1”“abc” 交给 domain 拒绝为 invalid_progress） */
const countOf = (text: string) => (text.trim() === "" ? 0 : Number(text));

/** 交给 domain 的 editItem：进度的两个数从输入框的字换成数 */
export function toItemEdit(values: EditValues): ItemEdit {
  return {
    ...values,
    target_count: countOf(values.target_count),
    done_count: countOf(values.done_count),
  };
}
