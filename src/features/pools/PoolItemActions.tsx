import { useContext, useState } from "react";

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
import { useItemActions } from "@/data/queries";
import {
  countInPool,
  editItem,
  evictItem,
  poolShortfall,
  type Eviction,
} from "@/domain/pools";
import type { DateString } from "@/domain/dates";
import { abandonTask } from "@/domain/schedule";
import type { Item, NewTag, Pool, Settings } from "@/domain/types";
import { DeleteButton } from "@/features/deletion/DeleteButton";
import { ItemHistory } from "@/features/history/ItemHistory";
import { ReasonPicker } from "@/features/today/ReasonPicker";
import { reasonOf, type ReasonDraft } from "@/features/today/reasonDraft";
import { useSubmit } from "@/hooks/useSubmit";

import { EditItemForm } from "./EditItemForm";
import { editValues, toItemEdit, type EditValues } from "./editValues";
import { EvictPicker } from "./EvictPicker";

type Step =
  | { kind: "menu" }
  | { kind: "edit" }
  | { kind: "evict"; pool: Pool }
  | { kind: "abandon" }
  /** 操作记录（v0.5 2.3） */
  | { kind: "history" };

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  /** 池子里的条目：换池时数目标池的名额 */
  items: readonly Item[];
  /** 给了就在菜单里放一个“完成”（灵感没有勾选框）；点了关掉对话框，由调用方提交 */
  onComplete?: () => void;
  /**
   * 从哪一步开始：“更多操作”从菜单开始，点卡片直接到编辑（v0.5 1.1），
   * 点那一行小字直接到操作记录（v0.5 2.3）
   */
  start?: "menu" | "edit" | "history";
  onClose: () => void;
}

/**
 * 池子里一条的“更多操作”：编辑（改文字、换池）、完成（只有灵感）、放弃（交代原因、点确定提交），
 * 建了以后没处理过的还有删除（v0.3 M53，点两次确认）。
 * 换进满了的池子时，先在那个池子里完成或放弃一条，和换池一起提交。失败时对话框不关，改到一半的内容留着。
 * 点卡片打开时直接是编辑（v0.5 1.1），点那一行小字直接是操作记录（v0.5 2.3），“返回”就是关掉。
 */
export function PoolItemActions({
  item,
  today,
  settings,
  items,
  onComplete,
  start = "menu",
  onClose,
}: Props) {
  const phone = useContext(PhoneContext);
  const [step, setStep] = useState<Step>({ kind: start });
  const [values, setValues] = useState<EditValues>(() => editValues(item));
  const { run, busy } = useSubmit();
  // 能不能删要看操作记录（v0.3 M53）
  const actions = useItemActions(start === "menu" ? [item.id] : []).data?.get(
    item.id,
  );
  const ctx = () => ({ now: new Date(), settings, items });

  async function abandon(draft: ReasonDraft) {
    const saved = await run(abandonTask(item, reasonOf(draft), ctx()), {
      tags: draft.creates,
      retry: () => void abandon(draft),
    });
    if (saved) onClose();
  }

  async function save(evict?: Eviction, tags: NewTag[] = []) {
    const result = editItem(item, toItemEdit(values), ctx(), evict);
    if (!result.ok && result.reason === "pool_full") {
      // 超出上限不止一条：这次只腾出选中的那条
      if (evict) await run(evictItem(evict, ctx()), { tags });
      else setStep({ kind: "evict", pool: values.pool });
      return;
    }
    if (result.ok && result.updates.length === 0) {
      onClose();
      return;
    }
    const saved = await run(result, {
      tags,
      retry: () => void save(evict, tags),
    });
    if (saved) onClose();
  }

  const title = (): string => {
    switch (step.kind) {
      case "abandon":
        return copy.tags.prompts.abandon;
      case "history":
        return copy.history.title;
      case "edit":
        return copy.pools.edit;
      case "evict":
        return copy.pools.full.title(
          copy.pools.names[step.pool],
          countInPool(items, step.pool),
          settings.pool_limits[step.pool],
        );
      case "menu":
        return item.title;
    }
  };

  const description = (): string => {
    switch (step.kind) {
      case "abandon":
      case "history":
        return item.title;
      case "evict": {
        const limit = settings.pool_limits[step.pool];
        const needed = poolShortfall(items, step.pool, limit, item.id);
        return needed > 1 ? copy.pools.full.over(needed) : copy.pools.full.hint;
      }
      default:
        return "";
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        data-phone-sheet={(phone && step.kind === "menu") || undefined}
        className="top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug break-words">
            {title()}
          </DialogTitle>
          <DialogDescription className="break-words">
            {description()}
          </DialogDescription>
        </DialogHeader>

        {step.kind === "menu" && (
          <div className="grid gap-2">
            <Button
              variant="secondary"
              onClick={() => setStep({ kind: "edit" })}
            >
              {copy.pools.edit}
            </Button>
            {onComplete && (
              <Button
                variant="secondary"
                onClick={() => {
                  onComplete();
                  onClose();
                }}
              >
                {copy.pools.complete}
              </Button>
            )}
            <Button
              variant="secondary"
              className="text-destructive"
              onClick={() => setStep({ kind: "abandon" })}
            >
              {copy.pools.abandon}
            </Button>
            <Button
              variant="secondary"
              onClick={() => setStep({ kind: "history" })}
            >
              {copy.history.open}
            </Button>
            <DeleteButton item={item} actions={actions} onDeleted={onClose} />
          </div>
        )}

        {step.kind === "edit" && (
          <EditItemForm
            values={values}
            onChange={setValues}
            onSave={() => void save()}
            busy={busy}
            today={today}
          />
        )}

        {step.kind === "evict" && (
          <EvictPicker
            pool={step.pool}
            items={items}
            settings={settings}
            busy={busy}
            onEvict={(evict, tags) => save(evict, tags)}
            onBack={() => setStep({ kind: "edit" })}
          />
        )}

        {step.kind === "abandon" && (
          <ReasonPicker
            action="abandon"
            busy={busy}
            onConfirm={(draft) => void abandon(draft)}
          />
        )}

        {step.kind === "history" && (
          <ItemHistory item={item.id} today={today} />
        )}

        {(step.kind === "edit" ||
          step.kind === "abandon" ||
          step.kind === "history") && (
          <Button
            variant="ghost"
            size="sm"
            className="justify-self-start"
            onClick={() =>
              step.kind === start ? onClose() : setStep({ kind: "menu" })
            }
          >
            {copy.tags.back}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
