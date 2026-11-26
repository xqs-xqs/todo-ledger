import { isAiSource, type AiSource } from "@/domain/links";
import type { Item, Pool } from "@/domain/types";

export interface EditValues {
  title: string;
  note: string;
  url: string;
  /** 自己选的来源（待看回答选是哪个 AI 的，v0.3），空的是不选 */
  platform: AiSource | "";
  /** 截止日期（v0.3），空的是不设 */
  due_date: string;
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
    pool: item.pool,
  };
}
