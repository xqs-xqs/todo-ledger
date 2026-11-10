import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import { addDays, type DateString } from "@/domain/dates";
import {
  abandonTask,
  deferTarget,
  deferTask,
  moveKind,
  moveTask,
} from "@/domain/schedule";
import type { Item, NewTag, Settings, Tag } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";
import { formatShortDate } from "@/lib/format";

import { TagPicker } from "./TagPicker";

type TagAction = "reschedule" | "defer" | "abandon";

export type Step =
  { kind: "menu" } | { kind: "move" } | { kind: "tag"; action: TagAction };

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  items: readonly Item[];
  /** 从哪一步开始：卡片上从菜单开始，收尾里点了动作按钮直接到那一步 */
  start?: Step;
  onClose: () => void;
}

const MENU: Step = { kind: "menu" };

/**
 * 任务的操作：挪日期、顺延、放弃。卡片上先出菜单（挪日期、放弃），收尾里直接从某一步开始。
 * 挪日期先选日子：到期前算调整计划，直接提交；到期后算改期，再选标签。顺延、放弃直接选标签。
 * 选中标签就提交。失败时对话框不关，选好的日期留着。
 */
export function TaskActions({
  item,
  today,
  settings,
  items,
  start = MENU,
  onClose,
}: Props) {
  const [step, setStep] = useState<Step>(start);
  // 默认往后挪一天：以后的任务从它的计划日期往后，今天和过期的挪到明天
  const [date, setDate] = useState(() =>
    addDays(item.planned_date > today ? item.planned_date : today, 1),
  );
  const { run, busy } = useSubmit();
  const ctx = () => ({ now: new Date(), settings, items });

  function finish(message?: string) {
    if (message) toast.success(message);
    onClose();
  }

  async function confirmMove() {
    const result = moveTask(item, { date }, ctx());
    // 改期要标签：日期本身没问题时 domain 才会走到这一步
    if (!result.ok && result.reason === "tag_required") {
      setStep({ kind: "tag", action: "reschedule" });
      return;
    }
    if (await run(result, { retry: () => void confirmMove() })) {
      finish(copy.move.done(formatShortDate(date, today)));
    }
  }

  async function pickTag(action: TagAction, tag: Tag, create: NewTag | null) {
    const result =
      action === "reschedule"
        ? moveTask(item, { date, tag: tag.id }, ctx())
        : action === "defer"
          ? deferTask(item, { tag: tag.id }, ctx())
          : abandonTask(item, { tag: tag.id }, ctx());
    const saved = await run(result, {
      tags: create ? [create] : [],
      retry: () => void pickTag(action, tag, create),
    });
    if (saved) finish(successMessage(action));
  }

  function successMessage(action: TagAction): string | undefined {
    switch (action) {
      case "reschedule":
        return copy.move.done(formatShortDate(date, today));
      case "defer":
        return copy.review.deferred(
          formatShortDate(deferTarget(item, today), today),
        );
      case "abandon":
        return undefined;
    }
  }

  /** “返回”回到上一步；已经是开始的那一步就关掉对话框 */
  function back() {
    const previous: Step =
      step.kind === "tag" && step.action === "reschedule"
        ? { kind: "move" }
        : MENU;
    if (previous.kind === "menu" && start.kind !== "menu") onClose();
    else setStep(previous);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        // 手机上贴近顶部，弹出键盘时不被挡住
        className="top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
        // 打开时不自动聚焦第一个按钮或输入框：不预选，也不在手机上弹出键盘
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug break-words">
            {step.kind === "tag"
              ? copy.tags.prompts[step.action]
              : step.kind === "move"
                ? copy.move.title
                : item.title}
          </DialogTitle>
          <DialogDescription>
            {step.kind === "move"
              ? moveKind(item, today) === "adjust"
                ? copy.move.adjustHint
                : copy.move.rescheduleHint
              : step.kind === "tag"
                ? item.title
                : ""}
          </DialogDescription>
        </DialogHeader>

        {step.kind === "menu" && (
          <div className="grid gap-2">
            <Button
              variant="secondary"
              onClick={() => setStep({ kind: "move" })}
            >
              {copy.task.move}
            </Button>
            <Button
              variant="secondary"
              className="text-destructive"
              onClick={() => setStep({ kind: "tag", action: "abandon" })}
            >
              {copy.task.abandon}
            </Button>
          </div>
        )}

        {step.kind === "move" && (
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void confirmMove();
            }}
          >
            <Input
              type="date"
              aria-label={copy.move.title}
              className="w-auto"
              min={today}
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
            <Button type="submit" className="ml-auto" disabled={busy}>
              {moveKind(item, today) === "adjust"
                ? copy.move.confirm
                : copy.move.next}
            </Button>
          </form>
        )}

        {step.kind === "tag" && (
          <TagPicker
            action={step.action}
            busy={busy}
            onPick={(tag, create) => void pickTag(step.action, tag, create)}
          />
        )}

        {step.kind !== "menu" && (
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
