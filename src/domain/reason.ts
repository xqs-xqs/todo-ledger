// 交代原因（v0.5）：除“完成”外每个处理动作都要交代原因——选几个标签、写一段说明，至少一样。
// 标签是几个字的、会反复出现的原因，给周报的原因排行数数；说明记这一次的具体情况，不进排行。
// v0.5 以前是必须选一个标签；那时的操作记录迁移后是只有一个标签的一组、说明是空的。
// “至少一样”只在这里查，服务器不复核（和 v0.5 以前“必须选标签”一样）。

/** 处理动作收到的原因：标签是记录 id。 */
export interface Reason {
  tags?: readonly string[];
  note?: string;
}

/** 写进操作记录的样子。 */
export interface ReasonFields {
  /** 去掉了空的和重复的，按选的先后；没选是空的一组 */
  tags: string[];
  /** 去掉了首尾空白。没写就不带（和操作记录里别的用不上的字段一样，存进去是空的） */
  note?: string;
}

/** 说明整理成要存的样子：去掉首尾空白，中间的换行留着。 */
export function normalizeNote(note: string): string {
  return note.trim();
}

/** 整理成要写进操作记录的样子。标签和说明都是空的返回 null（要交代原因）。 */
export function reasonFields(reason: Reason): ReasonFields | null {
  const tags = [...new Set((reason.tags ?? []).filter((tag) => tag !== ""))];
  const note = normalizeNote(reason.note ?? "");
  if (tags.length === 0 && note === "") return null;
  return note === "" ? { tags } : { tags, note };
}
