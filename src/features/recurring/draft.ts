// 周期事项表单里填的（输入框里都是文字），和 domain 的 RecurringInput 互相换算。规则本身在 src/domain/recurring.ts。
import type { DateString } from "@/domain/dates";
import {
  defaultNextDue,
  isValidRule,
  parseRemindDays,
  remindDaysText,
  type RecurringInput,
} from "@/domain/recurring";
import type { Recurring, RecurringRule, RejectReason } from "@/domain/types";
import { hasStrings } from "@/lib/devicePrefs";

export const RULE_KINDS = ["monthly", "yearly", "every_days"] as const;

export interface RecurringDraft {
  name: string;
  kind: RecurringRule["kind"];
  /** 每月、每年的“几号” */
  day: string;
  /** 每年的“几月” */
  month: string;
  /** 每 N 天的 N */
  everyDays: string;
  /** 下次到期日；空的是还没自己选过，跟着规则算（defaultNextDue） */
  nextDue: DateString;
  /** 提前几天，“3, 1” */
  remind: string;
  note: string;
}

const FIELDS = [
  "name",
  "kind",
  "day",
  "month",
  "everyDays",
  "nextDue",
  "remind",
  "note",
] as const;

/** 本机存的草稿认不认（关掉再打开时读回来，可能是旧版本存的或坏的）。 */
export function isRecurringDraft(value: unknown): value is RecurringDraft {
  return (
    hasStrings(value, FIELDS) &&
    RULE_KINDS.some((kind) => kind === (value as RecurringDraft).kind)
  );
}

/** 新建时的空表单：每月，提前天数取设置里的默认值。 */
export function emptyDraft(remindDays: readonly number[]): RecurringDraft {
  return {
    name: "",
    kind: "monthly",
    day: "",
    month: "",
    everyDays: "",
    nextDue: "",
    remind: remindDaysText(remindDays),
    note: "",
  };
}

/** 编辑时从已有的周期事项填好表单。 */
export function draftOf(recurring: Recurring): RecurringDraft {
  const { rule } = recurring;
  return {
    name: recurring.name,
    kind: rule.kind,
    day: rule.kind === "every_days" ? "" : String(rule.day),
    month: rule.kind === "yearly" ? String(rule.month) : "",
    everyDays: rule.kind === "every_days" ? String(rule.days) : "",
    nextDue: recurring.next_due,
    remind: remindDaysText(recurring.remind_days),
    note: recurring.note,
  };
}

const toInt = (text: string) =>
  /^\d+$/.test(text.trim()) ? Number(text.trim()) : NaN;

/** 表单里的规则；没填完或填得不对是 null。 */
export function draftRule(draft: RecurringDraft): RecurringRule | null {
  const rule: RecurringRule =
    draft.kind === "monthly"
      ? { kind: "monthly", day: toInt(draft.day) }
      : draft.kind === "yearly"
        ? { kind: "yearly", month: toInt(draft.month), day: toInt(draft.day) }
        : { kind: "every_days", days: toInt(draft.everyDays) };
  return isValidRule(rule) ? rule : null;
}

/** 日期框里显示的到期日：自己选过的用选的，没选过的按规则算；规则没填好时是空的。 */
export function draftNextDue(
  draft: RecurringDraft,
  today: DateString,
): DateString {
  if (draft.nextDue !== "") return draft.nextDue;
  const rule = draftRule(draft);
  return rule ? defaultNextDue(rule, today) : "";
}

/** 换成 domain 的输入；规则、提前天数写得不对给出原因（名字、日期由 domain 查）。 */
export function draftInput(
  draft: RecurringDraft,
  today: DateString,
): RecurringInput | RejectReason {
  const rule = draftRule(draft);
  if (!rule) return "invalid_rule";
  const remindDays = parseRemindDays(draft.remind);
  if (!remindDays) return "invalid_remind_days";
  return {
    name: draft.name,
    rule,
    next_due: draftNextDue(draft, today),
    remind_days: remindDays,
    note: draft.note,
  };
}
