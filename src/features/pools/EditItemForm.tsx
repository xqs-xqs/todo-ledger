import { useId } from "react";

import { DueDateField } from "@/components/due-date-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import { POOL_FIELDS } from "@/domain/pools";
import { POOLS, type Pool } from "@/domain/types";
import { cn } from "@/lib/utils";

import type { EditValues } from "./editValues";
import { LinkField } from "./LinkField";
import { SourcePicker } from "./SourcePicker";

interface Props {
  /** 改到一半的内容由外面保管：去腾名额再返回、提交失败，内容都还在 */
  values: EditValues;
  onChange: (values: EditValues) => void;
  onSave: () => void;
  busy: boolean;
  /** 不能换池（日程里的任务）：不显示“所属池子” */
  poolLocked?: boolean;
  /** 截止日期最早能改到哪天 */
  today: DateString;
  /** 截止日期改不了（周期事项的那一期：截止日期就是到期日） */
  dueLocked?: boolean;
}

/**
 * 编辑池子里的一条：标题、备注或链接（看池子），所属池子。日程里的任务用同一个表单，没有所属池子。
 * 新池子没有的字段，里面有内容就照样显示，不让内容藏起来。
 * 待看视频、待看文章的链接框能粘分享文字；待看回答能改是哪个 AI 的回答（v0.3 M25）。
 * v0.5 1.4 起除灵感外每个池子都有链接框（日程里的任务按它来的池子），除待看回答外都能粘分享文字。
 * 灵感和本来就有换行的标题用多行输入，单行输入框会把换行吞掉。
 * 截止日期（v0.3）每个池子都能设，改它不记操作记录；周期事项的那一期改不了，下面写原因。
 * 进度（v0.4）也是每个池子都能设：“进度 [已完成] / [目标数]”，目标数空着就是不设，已完成数先不能填。
 */
export function EditItemForm({
  values,
  onChange,
  onSave,
  busy,
  poolLocked = false,
  today,
  dueLocked = false,
}: Props) {
  const fields = POOL_FIELDS[values.pool];
  const showNote = fields.note || values.note !== "";
  const showUrl = fields.url || values.url !== "";
  const showSource = fields.source || values.platform !== "";
  const multiline = values.pool === "idea" || values.title.includes("\n");
  const set = (change: Partial<EditValues>) =>
    onChange({ ...values, ...change });
  const titleProps = {
    "aria-label": copy.pools.titleLabels[values.pool],
    placeholder: copy.pools.titleLabels[values.pool],
    value: values.title,
  };

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      {multiline ? (
        <Textarea
          {...titleProps}
          onChange={(event) => set({ title: event.target.value })}
        />
      ) : (
        <Input
          {...titleProps}
          onChange={(event) => set({ title: event.target.value })}
        />
      )}
      {showNote && (
        <Textarea
          aria-label={copy.pools.noteLabels[values.pool]}
          placeholder={copy.pools.noteLabels[values.pool]}
          value={values.note}
          onChange={(event) => set({ note: event.target.value })}
        />
      )}
      {showUrl && (
        <LinkField
          share={fields.share}
          label={fields.share && !fields.note ? undefined : copy.pools.url}
          value={values.url}
          onChange={(url) => set({ url })}
        />
      )}
      {showSource && (
        <SourcePicker
          value={values.platform}
          onChange={(platform) => set({ platform })}
        />
      )}
      <DueDateField
        value={values.due_date}
        onChange={(due_date) => set({ due_date })}
        min={today}
        disabled={dueLocked}
      />
      {dueLocked && (
        <p className="text-muted-foreground text-xs">
          {copy.due.recurringLocked}
        </p>
      )}
      <ProgressFields
        target={values.target_count}
        done={values.done_count}
        // 清掉目标数时已完成数一起清掉（domain 也会清）
        onChange={(target_count, done_count) =>
          set({
            target_count,
            done_count: target_count.trim() === "" ? "" : done_count,
          })
        }
      />
      <div className="flex items-center gap-2">
        {!poolLocked && (
          <PoolSelect value={values.pool} onChange={(pool) => set({ pool })} />
        )}
        <Button type="submit" className="ml-auto" disabled={busy}>
          {copy.pools.save}
        </Button>
      </div>
    </form>
  );
}

function PoolSelect({
  value,
  onChange,
}: {
  value: Pool;
  onChange: (pool: Pool) => void;
}) {
  return (
    <>
      <label
        className="text-muted-foreground shrink-0 text-sm"
        htmlFor="edit-pool"
      >
        {copy.pools.pool}
      </label>
      <select
        id="edit-pool"
        value={value}
        onChange={(event) => onChange(event.target.value as Pool)}
        className={cn(
          "border-input h-9 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-base shadow-xs outline-none md:text-sm",
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] dark:bg-input/30",
        )}
      >
        {POOLS.map((pool) => (
          <option key={pool} value={pool}>
            {copy.pools.names[pool]}
          </option>
        ))}
      </select>
    </>
  );
}

/** 进度的两个数（v0.4）：弹数字键盘，校验在 domain（不是非负整数的保存时拒绝） */
function ProgressFields({
  target,
  done,
  onChange,
}: {
  target: string;
  done: string;
  onChange: (target: string, done: string) => void;
}) {
  const id = useId();
  const noTarget = target.trim() === "";
  // 不用 type="number"：它自带的校验提示跟着系统语言走（Windows 上是英文），
  // 也会拦下 2.5 这类输入不让提交；这里只要数字键盘，不对的由 domain 拒绝、提示中文
  const numberProps = {
    type: "text",
    inputMode: "numeric",
    autoComplete: "off",
    className: "w-20",
  } as const;
  return (
    <div className="flex items-center gap-1.5">
      <label
        className="text-muted-foreground shrink-0 text-sm"
        htmlFor={`${id}-done`}
      >
        {copy.progress.label}
      </label>
      <Input
        {...numberProps}
        id={`${id}-done`}
        aria-label={copy.progress.done}
        placeholder={noTarget ? "" : "0"}
        title={noTarget ? copy.progress.targetFirst : undefined}
        disabled={noTarget}
        value={done}
        onChange={(event) => onChange(target, event.target.value)}
      />
      <span className="text-muted-foreground">/</span>
      <Input
        {...numberProps}
        aria-label={copy.progress.target}
        placeholder={copy.progress.target}
        value={target}
        onChange={(event) => onChange(event.target.value, done)}
      />
    </div>
  );
}
