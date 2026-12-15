import { copy } from "@/copy";
import { cardOpenProps } from "@/lib/cardOpen";
import { useState, useRef } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  Ellipsis,
  ListChecks,
  Minus,
  Plus,
} from "lucide-react";
import { SourceIcon } from "@/components/source-icon";
import { Fold, FoldToggle } from "@/components/fold";
import { useFold } from "@/hooks/useFold";
import { ProgressBar } from "@/components/progress-bar";
import { NoteText } from "@/components/note-text";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useRecurring } from "@/data/queries";
import { savedItem, savedRecurring } from "@/data/writes";
import { diffDays } from "@/domain/dates";
import { taskDelayDays, delayLevel } from "@/domain/delay";
import { parseLine, toggleCheck } from "@/domain/note";
import { editItem } from "@/domain/pools";
import { completeTask, uncompleteTask } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import type { DragHandle } from "@/features/drag/hooks";
import { TaskActions, type Step } from "@/features/today/TaskActions";
import { TaskMeta } from "@/features/today/TaskMeta";
import { useSubmit } from "@/hooks/useSubmit";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { clearUndo, offerUndo } from "./recent";
import { FlickRow } from "./FlickRow";

export interface TaskContext {
  today: string;
  items: readonly Item[];
  settings: Settings;
}
interface Props extends TaskContext {
  item: Item;
  drag?: DragHandle;
  flick?: boolean;
  onBoard?: boolean;
}
function notice(item: Item, today: string, settings: Settings) {
  const delay = taskDelayDays(item, today);
  if (item.due_date) {
    const left = diffDays(today, item.due_date);
    if (left < 0) return copy.agenda.overdue(-left);
    if (!left) return copy.due.left(0);
    if (left <= (settings.due_lead_days || 0))
      return copy.agenda.due(formatShortDate(item.due_date, today));
  }
  return delay > 0 ? copy.agenda.delay(delay) : "";
}
export function QuietTask({ item, drag, flick, onBoard, ...context }: Props) {
  const { today, settings, items } = context;
  const { run, busy } = useSubmit();
  const recurring = useRecurring().data;
  const [action, act] = useState<Step | null>(null);
  const [editing, edit] = useState(false);
  const titleFold = useFold(item.id);
  const { expanded, toggle: toggleNote } = useFold("note:" + item.id);
  const expand = (next: boolean) => {
    if (next !== expanded) toggleNote();
  };
  const [leaving, leave] = useState(false);
  const container = useRef<HTMLLIElement>(null);
  const done = item.state === "done";
  const blocked = busy || leaving;
  const lines = item.note.split("\n").map(parseLine);
  const checks = lines.filter((line) => line.kind === "check");
  const first = lines.find((line) => line.kind !== "check" && line.text.trim());
  const showNote = Boolean(item.note) && expanded;
  const alert = done ? "" : notice(item, today, settings);
  const saveChange = async (changes: Parameters<typeof editItem>[1]) =>
    run(editItem(item, changes, { now: new Date(), settings, items }));
  async function toggle() {
    if (blocked) return;
    const ctx = { now: new Date(), settings, items, recurring };
    const result = done ? uncompleteTask(item, ctx) : completeTask(item, ctx);
    const saving = run(result, { retry: () => void toggle() });
    if (
      !done &&
      result.ok &&
      !matchMedia("(prefers-reduced-motion:reduce)").matches
    ) {
      leave(true);
      const el = container.current;
      if (el) {
        const height = el.getBoundingClientRect().height + "px";
        const frames = [
          { height, opacity: 1 },
          { height, opacity: 0.3, offset: 0.35 },
          { height: "0px", opacity: 0 },
        ];
        void el
          .animate(frames, {
            duration: 185,
            delay: 155,
            fill: "forwards",
            easing: "cubic-bezier(.3,0,.15,1)",
          })
          .finished.catch(() => {});
      }
    }
    const saved = await saving;
    if (!saved) {
      leave(false);
      container.current?.getAnimations().forEach((a) => a.cancel());
      return;
    }
    if (done) {
      clearUndo();
      return;
    }
    const update = result.ok && result.updates[0];
    if (update) {
      const after = savedItem(item, update);
      // 周期事项那一期：完成时周期事项已推到下一期、版本号 +1，撤销要拿完成后的那份
      const recurringAfter =
        result.ok && recurring
          ? savedRecurring(recurring, result.recurringUpdates ?? [])
          : recurring;
      const next = result.ok && result.recurringUpdates?.[0]?.changes.next_due;
      offerUndo(
        () =>
          void run(
            uncompleteTask(after, {
              ...ctx,
              recurring: recurringAfter,
              now: new Date(),
            }),
          ),
        next
          ? copy.agenda.next(formatShortDate(next, today))
          : copy.today.doneHeading,
      );
    }
  }
  function toggleLine(index: number) {
    const note = toggleCheck(item.note, index);
    if (note !== null) void saveChange({ note });
  }
  const seeHistory = () => act({ kind: "history" });
  const counters = !done && (
    <div className="q-indicators">
      {alert && (
        <button
          className="delay-flag"
          data-level={delayLevel(
            taskDelayDays(item, today),
            settings.delay_levels,
          )}
          title={copy.agenda.history}
          disabled={blocked}
          onClick={seeHistory}
        >
          {alert}
        </button>
      )}
      {item.target_count > 0 && (
        <Popover>
          <PopoverTrigger
            className="q-progress"
            aria-label={
              copy.agenda.adjust +
              "，" +
              copy.progress.count(item.done_count, item.target_count)
            }
            title={copy.agenda.adjust}
            disabled={blocked}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 20 20"
              fill="none"
              strokeWidth="2.4"
              aria-hidden
            >
              <circle
                cx="10"
                cy="10"
                r="8"
                stroke="currentColor"
                opacity=".19"
              />
              <circle
                cx="10"
                cy="10"
                r="8"
                stroke="var(--q-accent)"
                strokeLinecap="round"
                pathLength="100"
                strokeDasharray={
                  Math.min(item.done_count / item.target_count, 1) * 100 +
                  " 100"
                }
                transform="rotate(-90 10 10)"
              />
            </svg>
            <span>
              {item.done_count}
              <i>/</i>
              {item.target_count}
            </span>
          </PopoverTrigger>
          <PopoverContent
            className="q-stepper"
            collisionPadding={12}
            align="center"
            sideOffset={6}
            aria-label={copy.agenda.adjust}
          >
            <button
              className="q-icon"
              aria-label={copy.agenda.subtract}
              disabled={blocked || !item.done_count}
              onClick={() =>
                void saveChange({ done_count: item.done_count - 1 })
              }
            >
              <Minus />
            </button>
            <output>
              {item.done_count} / {item.target_count}
            </output>
            <button
              className="q-icon"
              aria-label={copy.agenda.increment}
              disabled={blocked}
              onClick={() =>
                void saveChange({ done_count: item.done_count + 1 })
              }
            >
              <Plus />
            </button>
          </PopoverContent>
        </Popover>
      )}
      {checks.length > 0 && (
        <button
          className="q-checklist"
          aria-expanded={expanded}
          aria-label={expanded ? copy.agenda.closeList : copy.agenda.openList}
          onClick={() => expand(!expanded)}
        >
          <ListChecks />
          <span>
            {checks.filter((check) => check.checked).length}
            <i>/</i>
            {checks.length}
          </span>
        </button>
      )}
      {item.url && (
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          aria-label={copy.agenda.openLink + " " + item.title}
          title={copy.agenda.openLink}
          className="q-link"
        >
          <ArrowUpRight />
        </a>
      )}
    </div>
  );
  const actions = !done && (
    <button
      className="q-more q-icon"
      aria-label={copy.task.more + copy.task.separator + item.title}
      title={copy.task.more}
      disabled={blocked}
      onClick={() => act({ kind: "menu" })}
    >
      <Ellipsis />
    </button>
  );
  const open = () => (onBoard ? act({ kind: "edit" }) : edit(true));
  const card = cardOpenProps(done || editing || blocked ? undefined : open);
  return (
    <li
      data-card="quiet"
      data-state={item.state}
      data-item={item.id}
      {...card}
      ref={(node) => {
        container.current = node;
        drag?.ref(node);
      }}
      {...(editing || leaving ? {} : drag?.listeners)}
      style={drag?.style}
      className={cn(
        "q-task",
        drag?.className,
        drag?.dimmed && "opacity-40",
        editing && "is-editing",
        leaving && "is-leaving",
        flick && "can-flick",
        card.className,
      )}
    >
      {editing ? (
        <Editor
          item={item}
          context={context}
          close={() => edit(false)}
          busy={busy}
          open={act}
          save={saveChange}
        />
      ) : (
        <>
          <FlickRow
            enabled={Boolean(flick)}
            complete={() => void toggle()}
            blocked={blocked}
            action={act}
          >
            <div className="task-core">
              <button
                className="q-check"
                data-check
                role="checkbox"
                aria-checked={done || leaving}
                aria-label={
                  (done ? copy.task.uncomplete : copy.task.complete) +
                  " · " +
                  item.title
                }
                disabled={blocked}
                onClick={() => void toggle()}
              >
                <span>
                  <Check strokeWidth={2.7} />
                </span>
              </button>
              <div className="q-body">
                <div className="q-mainline">
                  <div className="item-line">
                    <Fold fold={titleFold} part="title">
                      <button
                        className="q-title"
                        disabled={blocked}
                        title={done ? copy.agenda.records : copy.agenda.edit}
                        onClick={done ? seeHistory : open}
                      >
                        <SourceIcon item={item} />
                        {item.title}
                      </button>
                    </Fold>
                    <FoldToggle fold={titleFold} />
                  </div>
                  {counters}
                  {flick && (
                    <button
                      title={copy.agenda.move}
                      disabled={blocked}
                      aria-label={
                        copy.agenda.move + copy.task.separator + item.title
                      }
                      className="q-icon flick-date"
                      onClick={() => act({ kind: "move" })}
                    >
                      <CalendarDays />
                    </button>
                  )}
                  {actions}
                </div>
                {showNote ? (
                  <div className="q-note-open">
                    <NoteText
                      text={item.note}
                      onToggle={!done ? toggleLine : undefined}
                      disabled={blocked}
                    />
                    <button
                      className="q-collapse-note"
                      onClick={() => expand(false)}
                    >
                      {copy.fold.collapse}
                      <ChevronDown />
                    </button>
                  </div>
                ) : (
                  !done &&
                  first && (
                    <button
                      className="q-note"
                      title={copy.agenda.expandNote}
                      onClick={() => expand(true)}
                    >
                      {first.text}
                    </button>
                  )
                )}
                {done && <ProgressBar item={item} />}
                {done && item.url && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="q-link"
                  >
                    {copy.agenda.openLink}
                    <ArrowUpRight />
                  </a>
                )}
                {done && item.note && !expanded && (
                  <button className="q-note" onClick={() => expand(!expanded)}>
                    {copy.agenda.viewNote}
                  </button>
                )}
              </div>
            </div>
          </FlickRow>
        </>
      )}
      {action && (
        <TaskActions
          {...context}
          item={item}
          start={action}
          onClose={() => act(null)}
        />
      )}
    </li>
  );
}

interface EditorProps {
  item: Item;
  context: TaskContext;
  busy: boolean;
  close: () => void;
  save: (change: Parameters<typeof editItem>[1]) => Promise<boolean>;
  open: (step: Step) => void;
}
function Editor({ item, context, busy, close, open, save }: EditorProps) {
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note);
  const pristine = title.trim() === item.title && note.trim() === item.note;
  async function finish(step?: Step) {
    if (!title.trim() || busy) return;
    if (pristine || (await save({ title, note }))) {
      close();
      if (step) open(step);
    }
  }
  return (
    <form
      className="q-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void finish();
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        }
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          void finish();
        }
      }}
    >
      <input
        aria-label={copy.agenda.editTitle}
        value={title}
        onChange={(e) => setTitle(e.currentTarget.value)}
        autoFocus
        onFocus={(e) => e.target.setSelectionRange(title.length, title.length)}
      />
      <textarea
        aria-label={copy.today.note}
        placeholder={copy.agenda.addNote}
        rows={Math.min(7, Math.max(1, note.split("\n").length))}
        value={note}
        onChange={(e) => setNote(e.currentTarget.value)}
      />
      <TaskMeta
        item={item}
        settings={context.settings}
        today={context.today}
        onOpen={() => void finish({ kind: "history" })}
      />
      <div className="q-edit-tools">
        <button
          type="button"
          aria-label={copy.task.move}
          title={copy.task.move}
          className="q-icon"
          onClick={() => void finish({ kind: "move" })}
        >
          <CalendarDays />
        </button>
        <button
          type="button"
          className="q-icon"
          aria-label={copy.task.more}
          title={copy.task.more}
          onClick={() => void finish({ kind: "menu" })}
        >
          <Ellipsis />
        </button>
        <button type="button" className="q-cancel" onClick={close}>
          {copy.composer.cancel}
        </button>
        <button
          type="submit"
          disabled={busy || !title.trim()}
          className="q-save"
        >
          {copy.pools.save}
        </button>
      </div>
    </form>
  );
}
