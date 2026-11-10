import { newRecordId } from "@/data/ids";
import type { DateString } from "@/domain/dates";
import type { SplitPart } from "@/domain/schedule";

/** 拆分表单的一行。id 先生成，重试时沿用，服务器不会存出两条。 */
export function newSplitPart(date: DateString): SplitPart {
  return { id: newRecordId(), title: "", date };
}
