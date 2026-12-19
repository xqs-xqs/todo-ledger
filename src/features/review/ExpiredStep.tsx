import { useState } from "react";
import { toast } from "sonner";

import { ItemTitle } from "@/components/item-title";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copy } from "@/copy";
import { savedItem } from "@/data/writes";
import type { DateString } from "@/domain/dates";
import { archiveIdea, renewBlocker, renewItem } from "@/domain/expiry";
import { abandonTask, completeTask, uncompleteTask } from "@/domain/schedule";
import type { ActionResult, Item, Settings } from "@/domain/types";
import { PoolMeta } from "@/features/pools/PoolMeta";
import { ScheduleDialog } from "@/features/pools/ScheduleDialog";
import { ReasonPicker } from "@/features/today/ReasonPicker";
import { reasonOf, type ReasonDraft } from "@/features/today/reasonDraft";
import { useSubmit } from "@/hooks/useSubmit";
import { cn } from "@/lib/utils";

interface Props {
  /** 过期的池中条目，按 expiredQueue 的顺序 */
  queue: readonly Item[];
  today: DateString;
  settings: Settings;
  /** 日程里的任务，“安排到”数每天的名额 */
  scheduleItems: readonly Item[];
}

/**
 * 收尾第 2 步：逐条处理事项池里放太久的条目，列在第 1 步（今天没处理的任务）下面。
 * 处理过的重新拉取后自己从队列里消失；排进今天的挪到上面一组。两组都空了才往下走（ReviewPage 决定）。
 */
export function ExpiredStep({ queue, today, settings, scheduleItems }: Props) {
  return (
    <section className="space-y-3">
      <div className="space-y-0.5 px-1">
        <h2 className="text-lg font-semibold">
          {copy.review.expired.title(queue.length)}
        </h2>
        <p className="text-muted-foreground text-sm">
          {copy.review.expired.hint}
        </p>
      </div>
      <ul className="space-y-2">
        {queue.map((item) => (
          <ExpiredCard
            key={item.id}
            item={item}
            today={today}
            settings={settings}
            scheduleItems={scheduleItems}
          />
        ))}
      </ul>
    </section>
  );
}

/** 要交代原因的三个动作 */
type TagAction = "renew" | "abandon" | "archive";

/**
 * 过期的一条：写着在哪个池子、放了多久；动作按钮直接摆在上面，选动作、交代原因、确定三次点击处理完。
 * 安排到（今天、明天或某一天）、完成（提示里可以撤销）、续期、放弃，灵感多一个归档。
 * 续期不能点时置灰，下面写原因（到了续期上限）。
 */
function ExpiredCard({
  item,
  today,
  settings,
  scheduleItems,
}: Omit<Props, "queue"> & { item: Item }) {
  const { run, busy } = useSubmit();
  const [tagging, setTagging] = useState<TagAction | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const ctx = () => ({ now: new Date(), settings });
  const blocker = renewBlocker(item, ctx());

  async function complete() {
    const result = completeTask(item, ctx());
    if (!(await run(result, { retry: () => void complete() }))) return;
    const update = result.ok ? result.updates[0] : undefined;
    if (!update) return;
    toast.success(copy.review.completed, {
      action: {
        label: copy.review.undo,
        onClick: () => void undo(savedItem(item, update)),
      },
    });
  }

  async function undo(done: Item) {
    await run(uncompleteTask(done, ctx()), { retry: () => void undo(done) });
  }

  async function confirm(action: TagAction, draft: ReasonDraft) {
    const input = reasonOf(draft);
    const result: ActionResult =
      action === "renew"
        ? renewItem(item, input, ctx())
        : action === "archive"
          ? archiveIdea(item, input, ctx())
          : abandonTask(item, input, ctx());
    const saved = await run(result, {
      tags: draft.creates,
      retry: () => void confirm(action, draft),
    });
    if (saved) setTagging(null);
  }

  return (
    <li className="bg-card text-card-foreground space-y-3 rounded-xl border p-3">
      <div className="space-y-0.5">
        <p className="text-muted-foreground text-xs">
          {copy.pools.names[item.pool]}
        </p>
        <ItemTitle
          item={item}
          className={cn(item.url === "" && "whitespace-pre-wrap")}
        />
        {item.note && (
          <p className="text-muted-foreground line-clamp-3 text-sm break-words whitespace-pre-wrap">
            {item.note}
          </p>
        )}
        <PoolMeta item={item} today={today} settings={settings} />
      </div>
      {/* 灵感五个按钮，手机上排成 3 + 2；别的池子四个，排成一行 */}
      <div
        className={cn(
          "grid gap-1.5",
          item.pool === "idea" ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-4",
        )}
      >
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => setScheduling(true)}
        >
          {copy.schedule.button}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void complete()}
        >
          {copy.review.complete}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || blocker !== null}
          onClick={() => setTagging("renew")}
        >
          {copy.review.expired.renew}
        </Button>
        {item.pool === "idea" && (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => setTagging("archive")}
          >
            {copy.review.expired.archive}
          </Button>
        )}
        <Button
          size="sm"
          variant="secondary"
          className="text-destructive"
          disabled={busy}
          onClick={() => setTagging("abandon")}
        >
          {copy.review.abandon}
        </Button>
      </div>
      {blocker === "renew_limit" && (
        <p className="text-muted-foreground text-xs">
          {copy.review.expired.renewBlocked(item.renew_count)}
        </p>
      )}

      {tagging && (
        <Dialog open onOpenChange={(open) => !open && setTagging(null)}>
          <DialogContent
            className="top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
            onOpenAutoFocus={(event) => event.preventDefault()}
          >
            <DialogHeader>
              <DialogTitle>{copy.tags.prompts[tagging]}</DialogTitle>
              <DialogDescription className="break-words">
                {item.title}
              </DialogDescription>
            </DialogHeader>
            <ReasonPicker
              action={tagging}
              busy={busy}
              onConfirm={(draft) => void confirm(tagging, draft)}
            />
          </DialogContent>
        </Dialog>
      )}
      {scheduling && (
        <ScheduleDialog
          item={item}
          today={today}
          settings={settings}
          scheduleItems={scheduleItems}
          onClose={() => setScheduling(false)}
        />
      )}
    </li>
  );
}
