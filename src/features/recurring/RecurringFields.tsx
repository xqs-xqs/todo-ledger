import { useId } from "react";

import { DatePicker } from "@/components/date-picker";
import { Segmented } from "@/components/segmented";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";

import { draftNextDue, RULE_KINDS, type RecurringDraft } from "./draft";

interface Props {
  draft: RecurringDraft;
  onChange: (change: Partial<RecurringDraft>) => void;
  today: DateString;
  /** 这一期已经在日程里：到期日不能改 */
  nextDueLocked?: boolean;
}

/**
 * 周期事项的表单格子（新建和编辑共用）：名称、周期（每月几号 / 每年几月几号 / 每 N 天）、下次到期、
 * 提前几天提醒、备注。到期日没自己选过时跟着周期算；换了周期也跟着变。
 */
export function RecurringFields({
  draft,
  onChange,
  today,
  nextDueLocked = false,
}: Props) {
  const id = useId();
  const { form } = copy.recurring;
  const number = (
    label: string,
    value: string,
    change: (text: string) => Partial<RecurringDraft>,
    max: number,
  ) => (
    <Input
      type="number"
      inputMode="numeric"
      min={1}
      max={max}
      step={1}
      aria-label={label}
      className="w-16 text-right"
      value={value}
      // 换了规则、自己没选过的到期日跟着重新算
      onChange={(event) => onChange(change(event.target.value))}
    />
  );

  return (
    <div className="space-y-2">
      <Input
        aria-label={form.name}
        placeholder={form.name}
        value={draft.name}
        onChange={(event) => onChange({ name: event.target.value })}
      />
      <Segmented
        options={RULE_KINDS}
        value={draft.kind}
        labels={copy.recurring.kinds}
        onChange={(kind) => onChange({ kind })}
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {draft.kind === "monthly" && (
          <>
            <span>{form.monthlyBefore}</span>
            {number(form.monthlyAfter, draft.day, (day) => ({ day }), 31)}
            <span>{form.monthlyAfter}</span>
          </>
        )}
        {draft.kind === "yearly" && (
          <>
            {number(form.yearlyMonth, draft.month, (month) => ({ month }), 12)}
            <span>{form.yearlyMonth}</span>
            {number(form.yearlyDay, draft.day, (day) => ({ day }), 31)}
            <span>{form.yearlyDay}</span>
          </>
        )}
        {draft.kind === "every_days" && (
          <>
            <span>{form.everyBefore}</span>
            {number(
              form.everyAfter,
              draft.everyDays,
              (everyDays) => ({ everyDays }),
              3650,
            )}
            <span>{form.everyAfter}</span>
          </>
        )}
      </div>
      {draft.kind !== "every_days" && (
        <p className="text-muted-foreground text-xs">{form.shortMonthHint}</p>
      )}
      <div className="flex items-center gap-2 text-sm">
        <label htmlFor={`${id}-due`} className="shrink-0">
          {form.nextDue}
        </label>
        <DatePicker
          id={`${id}-due`}
          today={today}
          min={today}
          disabled={nextDueLocked}
          value={draftNextDue(draft, today)}
          onChange={(nextDue) => onChange({ nextDue })}
        />
      </div>
      {nextDueLocked && (
        <p className="text-muted-foreground text-xs">{form.nextDueLocked}</p>
      )}
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor={`${id}-remind`} className="shrink-0">
            {form.remind}
          </label>
          <Input
            id={`${id}-remind`}
            inputMode="numeric"
            value={draft.remind}
            onChange={(event) => onChange({ remind: event.target.value })}
          />
        </div>
        <p className="text-muted-foreground text-xs">{form.remindHint}</p>
      </div>
      <Textarea
        aria-label={form.note}
        placeholder={form.note}
        className="min-h-9"
        rows={1}
        value={draft.note}
        onChange={(event) => onChange({ note: event.target.value })}
      />
    </div>
  );
}
