import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copy } from "@/copy";
import { abandonTask } from "@/domain/schedule";
import type { Item, NewTag, Settings, Tag } from "@/domain/types";
import { TagPicker } from "@/features/today/TagPicker";
import { useSubmit } from "@/hooks/useSubmit";

type Step = { kind: "menu" } | { kind: "abandon" };

interface Props {
  item: Item;
  settings: Settings;
  onClose: () => void;
}

/** 池子里一条的“更多操作”：放弃（选标签即提交）。失败时对话框不关。 */
export function PoolItemActions({ item, settings, onClose }: Props) {
  const [step, setStep] = useState<Step>({ kind: "menu" });
  const { run, busy } = useSubmit();
  const ctx = () => ({ now: new Date(), settings });

  async function abandon(tag: Tag, create: NewTag | null) {
    const saved = await run(abandonTask(item, { tag: tag.id }, ctx()), {
      tags: create ? [create] : [],
      retry: () => void abandon(tag, create),
    });
    if (saved) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug break-words">
            {step.kind === "abandon" ? copy.tags.prompts.abandon : item.title}
          </DialogTitle>
          <DialogDescription>
            {step.kind === "abandon" ? item.title : ""}
          </DialogDescription>
        </DialogHeader>

        {step.kind === "menu" && (
          <div className="grid gap-2">
            <Button
              variant="secondary"
              className="text-destructive"
              onClick={() => setStep({ kind: "abandon" })}
            >
              {copy.pools.abandon}
            </Button>
          </div>
        )}

        {step.kind === "abandon" && (
          <>
            <TagPicker
              action="abandon"
              busy={busy}
              onPick={(tag, create) => void abandon(tag, create)}
            />
            <Button
              variant="ghost"
              size="sm"
              className="justify-self-start"
              onClick={() => setStep({ kind: "menu" })}
            >
              {copy.tags.back}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
