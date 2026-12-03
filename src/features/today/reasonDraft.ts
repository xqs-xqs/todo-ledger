// 交代原因的选择框（v0.5 2.2）里填到一半的内容：选中的标签、要新建的标签、说明。
// 点“确定”才和动作一起提交；提交失败时这些都留着，重试时新标签沿用同一个 id。
// “至少一样”由 domain 判断（reasonFields），这里只管选中、取消、新建。

import { reasonFields, type Reason } from "@/domain/reason";
import { pickTagByName } from "@/domain/tags";
import type { NewTag, Tag } from "@/domain/types";

export interface ReasonDraft {
  /** 选中的标签，按选的先后；当场新建的也在里面 */
  picked: Tag[];
  /** 当场新建、还没存的标签（picked 里的一部分），和动作一起提交 */
  creates: NewTag[];
  note: string;
}

export const EMPTY_REASON: ReasonDraft = { picked: [], creates: [], note: "" };

/** 点一个标签：没选中的选上，选中的取消。取消的是当场新建的，就不建它了。 */
export function toggleTag(draft: ReasonDraft, tag: Tag): ReasonDraft {
  if (!draft.picked.some((picked) => picked.id === tag.id)) {
    return { ...draft, picked: [...draft.picked, tag] };
  }
  return {
    ...draft,
    picked: draft.picked.filter((picked) => picked.id !== tag.id),
    creates: draft.creates.filter((create) => create.id !== tag.id),
  };
}

/**
 * 在输入框里打了名字、回车（或点“新建「……」”）：和已有的、刚新建的重名就选中那个，否则新建一个选上。
 * 已经选中的不取消（回车不是点按钮）。名字是空的不变。newId 给新标签用。
 */
export function addTypedTag(
  draft: ReasonDraft,
  name: string,
  tags: readonly Tag[],
  newId: string,
): ReasonDraft {
  const typed = pickTagByName(name, [...tags, ...draft.creates], newId);
  if (!typed) return draft;
  if (draft.picked.some((picked) => picked.id === typed.tag.id)) return draft;
  return {
    ...draft,
    picked: [...draft.picked, typed.tag],
    creates: typed.create ? [...draft.creates, typed.create] : draft.creates,
  };
}

/** 交给动作函数的原因。 */
export function reasonOf(draft: ReasonDraft): Reason {
  return { tags: draft.picked.map((tag) => tag.id), note: draft.note };
}

/** 能不能点“确定”：标签和说明至少一样。 */
export function canConfirm(draft: ReasonDraft): boolean {
  return reasonFields(reasonOf(draft)) !== null;
}
