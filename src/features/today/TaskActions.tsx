import { useContext, useState } from "react";
import { toast } from "sonner";

import { DatePicker } from "@/components/date-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PhoneContext } from "@/features/appearance/phone";
import { copy } from "@/copy";
import { useItemActions, usePoolItems, useRecurring } from "@/data/queries";
import { addDays, type DateString } from "@/domain/dates";
import { isUntouched } from "@/domain/deletion";
import { isPastDeadline } from "@/domain/due";
import {
  countInPool,
  editItem,
  evictItem,
  poolShortfall,
  returnToPool,
  type Eviction,
} from "@/domain/pools";
import {
  abandonTask,
  deferTarget,
  deferTask,
  moveKind,
  moveTask,
  splitTask,
  type SplitPart,
} from "@/domain/schedule";
import type { Reason } from "@/domain/reason";
import type { Item, NewTag, Settings } from "@/domain/types";
import { DeleteButton } from "@/features/deletion/DeleteButton";
import { DeleteRecurringButton } from "@/features/deletion/DeleteRecurringButton";
import { EditItemForm } from "@/features/pools/EditItemForm";
import {
  editValues,
  toItemEdit,
  type EditValues,
} from "@/features/pools/editValues";
import { ItemHistory } from "@/features/history/ItemHistory";
import { EvictPicker } from "@/features/pools/EvictPicker";
import { PhoneDates } from "@/features/today/PhoneDates";
import { useSubmit } from "@/hooks/useSubmit";
import { formatShortDate } from "@/lib/format";

import { ReasonPicker } from "./ReasonPicker";
import { reasonOf, type ReasonDraft } from "./reasonDraft";
import { SplitForm } from "./SplitForm";
import { newSplitPart } from "./splitParts";

type TagAction = "reschedule" | "defer" | "split" | "return" | "abandon";

export type Step =
  | { kind: "menu" }
  /** 改标题、备注、链接（不能换池） */
  | { kind: "edit" }
  | { kind: "move" }
  | { kind: "split" }
  /** 交代原因；initial 是腾名额前已经填好的 */
  | { kind: "tag"; action: TagAction; initial?: ReasonDraft }
  /** 放回时池子满了：填好的放回原因留着，先腾出一条 */
  | { kind: "evict"; reason: ReasonDraft }
  /** 操作记录（v0.5 2.3）：点卡片上那一行小字直接到这一步 */
  | { kind: "history" };

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  items: readonly Item[];
  /** 从哪一步开始：卡片上从菜单开始，收尾里点了动作按钮直接到那一步 */
  start?: Step;
  /** 拆分时子任务默认排在哪天；不给就是原来那天（过期的是今天） */
  splitDate?: DateString;
  /** 挪到哪天；不给就是往后挪一天。拖到某一天、要选改期标签时由拖拽给出 */
  moveTo?: DateString;
  onClose: () => void;
}

const MENU: Step = { kind: "menu" };

/**
 * 任务的操作：编辑、挪日期、顺延、拆分、放回事项池、放弃。卡片上先出菜单（编辑、挪日期、拆分、放回、放弃），
 * 收尾里直接从某一步开始。编辑只改文字，不要标签，失败时对话框不关、改到一半的内容留着。
 * 挪日期先选日子：到期前算调整计划，直接提交；到期后算改期，再交代原因。
 * 拆分先写子任务再交代原因。顺延、放回、放弃直接交代原因；放回时池子满了，再在池子里完成或放弃一条，一起提交。
 * 交代原因是选标签、写说明，点“确定”提交（v0.5 2.2）。失败时对话框不关，选好的日期、写好的子任务、原因都留着。
 * 周期事项的那一期没有拆分、放回（domain 也拒绝）；放弃就是跳过这一期，提示下一期哪天到期。
 * 建了以后没处理过的，菜单最下面有“删除”（v0.3 M53），点两次确认；
 * 周期事项那一期没动过的，删除是删整条周期事项（M54），确认时写明。
 */
export function TaskActions({
  item,
  today,
  settings,
  items,
  start = MENU,
  splitDate,
  moveTo,
  onClose,
}: Props) {
  const phone = useContext(PhoneContext);
  const [step, setStep] = useState<Step>(start);
  const [parts, setParts] = useState<SplitPart[]>(() => {
    const date =
      splitDate ?? (item.planned_date > today ? item.planned_date : today);
    return [newSplitPart(date), newSplitPart(date)];
  });
  // 默认往后挪一天：以后的任务从它的计划日期往后，今天和过期的挪到明天
  const [date, setDate] = useState(
    () =>
      moveTo ??
      addDays(item.planned_date > today ? item.planned_date : today, 1),
  );
  const [values, setValues] = useState<EditValues>(() => editValues(item));
  const { run, busy } = useSubmit();
  const pooled = usePoolItems();
  const recurring = useRecurring().data;
  const ctx = () => ({ now: new Date(), settings, items, recurring });
  const isRecurring = item.recurring !== "";
  const poolCtx = () => ({
    now: new Date(),
    settings,
    items: pooled.data ?? [],
  });
  const poolName = copy.pools.names[item.pool];
  // 能不能删要看操作记录（v0.3 M53）：只在卡片上打开菜单时取
  const actions = useItemActions(
    start.kind === "menu" ? [item.id] : [],
  ).data?.get(item.id);
  // 周期事项的那一期没动过的，删的是整条周期事项（M54）；挪过日期的算处理过，不要了就放弃
  const ownRecurring = recurring?.find((entry) => entry.id === item.recurring);

  function finish(message?: string) {
    if (message) toast.success(message);
    onClose();
  }

  async function saveEdit() {
    const result = editItem(item, toItemEdit(values), ctx());
    if (result.ok && result.updates.length === 0) {
      onClose();
      return;
    }
    if (await run(result, { retry: () => void saveEdit() })) onClose();
  }

  async function confirmMove() {
    const result = moveTask(item, { date }, ctx());
    // 改期要交代原因：日期本身没问题时 domain 才会走到这一步
    if (!result.ok && result.reason === "reason_required") {
      setStep({ kind: "tag", action: "reschedule" });
      return;
    }
    if (await run(result, { retry: () => void confirmMove() })) {
      finish(copy.move.done(formatShortDate(date, today)));
    }
  }

  async function confirmSplit() {
    const result = splitTask(item, { parts }, ctx());
    // 拆分总要交代原因：子任务都没问题时 domain 才会走到这一步
    if (!result.ok && result.reason === "reason_required") {
      setStep({ kind: "tag", action: "split" });
      return;
    }
    await run(result);
  }

  function actionResult(action: TagAction, reason: Reason) {
    switch (action) {
      case "reschedule":
        return moveTask(item, { date, ...reason }, ctx());
      case "defer":
        return deferTask(item, reason, ctx());
      case "split":
        return splitTask(item, { parts, ...reason }, ctx());
      case "return":
        return returnToPool(item, reason, poolCtx());
      case "abandon":
        return abandonTask(item, reason, ctx());
    }
  }

  async function confirmReason(action: TagAction, draft: ReasonDraft) {
    const result = actionResult(action, reasonOf(draft));
    if (!result.ok && result.reason === "pool_full") {
      setStep({ kind: "evict", reason: draft });
      return;
    }
    const saved = await run(result, {
      tags: draft.creates,
      retry: () => void confirmReason(action, draft),
    });
    if (saved) finish(successMessage(action, result));
  }

  /** 放回满了的池子：先腾出选中的那条，和放回一起提交；超出上限不止一条时只腾这一条 */
  async function returnWithEviction(
    draft: ReasonDraft,
    evict: Eviction,
    evictTags: NewTag[],
  ) {
    const result = returnToPool(item, reasonOf(draft), poolCtx(), evict);
    if (!result.ok && result.reason === "pool_full") {
      await run(evictItem(evict, poolCtx()), { tags: evictTags });
      return;
    }
    const saved = await run(result, {
      tags: [...draft.creates, ...evictTags],
      retry: () => void returnWithEviction(draft, evict, evictTags),
    });
    if (saved) finish(copy.task.returned(poolName));
  }

  function successMessage(
    action: TagAction,
    result: ReturnType<typeof actionResult>,
  ): string | undefined {
    switch (action) {
      case "split":
        return result.ok ? copy.split.done(result.creates.length) : undefined;
      case "reschedule":
        return copy.move.done(formatShortDate(date, today));
      case "defer":
        return copy.review.deferred(
          formatShortDate(deferTarget(item, today), today),
        );
      case "return":
        return copy.task.returned(poolName);
      case "abandon": {
        const next =
          result.ok && result.recurringUpdates?.[0]?.changes.next_due;
        return next
          ? copy.task.skipped(formatShortDate(next, today))
          : undefined;
      }
    }
  }

  /** “返回”回到上一步；已经是开始的那一步就关掉对话框 */
  function back() {
    const previous: Step =
      step.kind === "evict"
        ? { kind: "tag", action: "return", initial: step.reason }
        : step.kind !== "tag"
          ? MENU
          : step.action === "reschedule"
            ? { kind: "move" }
            : step.action === "split"
              ? { kind: "split" }
              : MENU;
    if (previous.kind === "menu" && start.kind !== "menu") onClose();
    else setStep(previous);
  }

  function description(): string {
    const beforeDue = moveKind(item, today) === "adjust";
    switch (step.kind) {
      case "move":
        return !beforeDue
          ? copy.move.rescheduleHint
          : isRecurring
            ? copy.move.adjustRecurringHint
            : copy.move.adjustHint;
      case "split":
        return beforeDue ? copy.split.adjustHint : copy.split.carryHint;
      case "tag":
      case "history":
        return item.title;
      case "edit":
        return "";
      case "evict": {
        const limit = settings.pool_limits[item.pool];
        const needed = poolShortfall(pooled.data ?? [], item.pool, limit);
        return needed > 1 ? copy.pools.full.over(needed) : copy.pools.full.hint;
      }
      case "menu":
        return "";
    }
  }

  function title(): string {
    switch (step.kind) {
      case "tag":
        return copy.tags.prompts[step.action];
      case "history":
        return copy.history.title;
      case "edit":
        return copy.pools.edit;
      case "move":
        return copy.move.title;
      case "split":
        return copy.split.title;
      case "evict":
        return copy.pools.full.title(
          poolName,
          countInPool(pooled.data ?? [], item.pool),
          settings.pool_limits[item.pool],
        );
      case "menu":
        return item.title;
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        data-phone-sheet={
          (phone && (step.kind === "menu" || step.kind === "move")) || undefined
        }
        // 要输入文字的步骤仍靠近顶部，避免被键盘挡住。
        className="top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
        // 打开时不自动聚焦第一个按钮或输入框：不预选，也不在手机上弹出键盘
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug break-words">
            {title()}
          </DialogTitle>
          <DialogDescription>{description()}</DialogDescription>
        </DialogHeader>

        {/* 挪到截止之后（v0.3）：提示一句，照样能挪。收尾里的顺延不提示 */}
        {(step.kind === "move" ||
          (step.kind === "tag" && step.action === "reschedule")) &&
          isPastDeadline(item, date) && (
            <p className="text-delay-2 text-sm">
              {copy.due.pastHint(formatShortDate(item.due_date, today))}
            </p>
          )}

        {step.kind === "menu" && (
          <div className="grid gap-2">
            <Button
              variant="secondary"
              onClick={() => setStep({ kind: "edit" })}
            >
              {copy.pools.edit}
            </Button>
            <Button
              variant="secondary"
              onClick={() => setStep({ kind: "move" })}
            >
              {copy.task.move}
            </Button>
            {!isRecurring && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => setStep({ kind: "split" })}
                >
                  {copy.task.split}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setStep({ kind: "tag", action: "return" })}
                >
                  {copy.task.return}
                </Button>
              </>
            )}
            <Button
              variant="secondary"
              className="text-destructive"
              onClick={() => setStep({ kind: "tag", action: "abandon" })}
            >
              {copy.task.abandon}
            </Button>
            <Button
              variant="secondary"
              onClick={() => setStep({ kind: "history" })}
            >
              {copy.history.open}
            </Button>
            <DeleteButton item={item} actions={actions} onDeleted={onClose} />
            {ownRecurring && actions && isUntouched(item, actions) && (
              <DeleteRecurringButton
                recurring={ownRecurring}
                hint={copy.deletion.recurring.instanceHint(ownRecurring.name)}
                onDeleted={onClose}
              />
            )}
          </div>
        )}

        {step.kind === "edit" && (
          <EditItemForm
            values={values}
            onChange={setValues}
            onSave={() => void saveEdit()}
            busy={busy}
            poolLocked
            today={today}
            dueLocked={isRecurring}
          />
        )}

        {phone && step.kind === "move" && (
          <PhoneDates
            today={today}
            items={items}
            limit={settings.daily_limit}
            current={item.planned_date}
            selected={date}
            busy={busy}
            onPick={setDate}
          />
        )}
        {step.kind === "move" && (
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void confirmMove();
            }}
          >
            <DatePicker
              aria-label={copy.move.title}
              today={today}
              min={today}
              value={date}
              onChange={setDate}
            />
            <Button type="submit" className="ml-auto" disabled={busy}>
              {moveKind(item, today) === "adjust"
                ? copy.move.confirm
                : copy.move.next}
            </Button>
          </form>
        )}

        {step.kind === "split" && (
          <SplitForm
            item={item}
            today={today}
            settings={settings}
            items={items}
            parts={parts}
            onChange={setParts}
            onNext={() => void confirmSplit()}
            busy={busy}
          />
        )}

        {step.kind === "tag" && (
          <ReasonPicker
            action={step.action}
            // 放回要先知道池子满没满
            busy={busy || (step.action === "return" && pooled.isPending)}
            initial={step.initial}
            onConfirm={(draft) => void confirmReason(step.action, draft)}
          />
        )}

        {step.kind === "history" && (
          <ItemHistory item={item.id} today={today} />
        )}

        {step.kind === "evict" && (
          <EvictPicker
            pool={item.pool}
            items={pooled.data ?? []}
            settings={settings}
            busy={busy}
            onEvict={(evict, tags) =>
              returnWithEviction(step.reason, evict, tags)
            }
            onBack={back}
          />
        )}

        {step.kind !== "menu" && step.kind !== "evict" && (
          <Button
            variant="ghost"
            size="sm"
            className="justify-self-start"
            onClick={back}
          >
            {copy.tags.back}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
