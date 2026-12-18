import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { cardOpenProps } from "@/lib/cardOpen";
import { useState } from "react";
import {
  ArrowUpRight,
  CalendarPlus,
  Check,
  ChevronUp,
  Ellipsis,
  ListChecks,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import { Fold, FoldToggle } from "@/components/fold";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { NoteText } from "@/components/note-text";
import { SourceIcon } from "@/components/source-icon";
import { copy } from "@/copy";
import { addDays } from "@/domain/dates";
import { isPastDeadline } from "@/domain/due";
import { isExpired } from "@/domain/expiry";
import { parseLine, toggleCheck } from "@/domain/note";
import { POOL_FIELDS, editItem } from "@/domain/pools";
import { isDayFull, scheduleItem } from "@/domain/schedule";
import type { Item } from "@/domain/types";
import { useDraggableCard } from "@/features/drag/hooks";
import { PoolItemActions } from "@/features/pools/PoolItemActions";
import { PoolMeta } from "@/features/pools/PoolMeta";
import { ScheduleDialog } from "@/features/pools/ScheduleDialog";
import { offerUndo } from "@/features/appearance/recent";
import { useCompleteItem } from "@/features/pools/useCompleteItem";
import { useFold } from "@/hooks/useFold";
import { useSubmit } from "@/hooks/useSubmit";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FlickRow } from "@/features/appearance/FlickRow";
import type { Board } from "./model";

type Action = "edit" | "menu" | "schedule" | "history" | "inline";
interface Props {
  item: Item;
  board: Board;
}

export function PoolLine({ item, board }: Props) {
  const { today, settings, pooled, items, view, style, wide } = board;
  const { complete, busy } = useCompleteItem(settings, offerUndo);
  const { run, submitting } = useSubmit();
  const [open, show] = useState<Action | null>(null);
  const [popup, peek] = useState(false);
  const [expanded, expand] = useState(false);
  const fold = useFold("pool:" + item.id);
  const {
    ref: setNode,
    style: dragStyle,
    listeners,
    className: dragClass,
    dimmed,
  } = useDraggableCard(item, { kind: "pool", pool: item.pool });
  const ctx = { items: pooled, settings, today };
  const editing = open === "inline";
  const flick = style === "flick";
  const plan = view === "combo";
  const blocked = busy || submitting;
  const isIdea = item.pool === "idea";
  const card = cardOpenProps(
    blocked || open ? undefined : () => show("inline"),
  );
  const day = (offset: number) => addDays(today, offset);
  const full = (offset: number) =>
    isDayFull(items, day(offset), settings.daily_limit);
  const expired = isExpired(item, today, settings);
  const due =
    item.due_date && copy.agenda.due(formatShortDate(item.due_date, today));
  const note = item.note.split("\n").map(parseLine);
  const summary = note.find((l) => l.kind !== "check" && l.text.trim());
  const checks = note.filter((l) => l.kind === "check");
  const toggle = () => {
    if (!blocked) void complete(item);
  };
  const edit = (changes: Parameters<typeof editItem>[1]) =>
    run(editItem(item, changes, { now: new Date(), settings, items: pooled }));
  const schedule = async (offset: number) => {
    if (blocked || full(offset)) return;
    const date = day(offset);
    if (
      await run(
        scheduleItem(item, { date }, { now: new Date(), settings, items }),
      )
    ) {
      if (isPastDeadline(item, date))
        toast.warning(
          copy.due.movedPast(
            formatShortDate(date, today),
            formatShortDate(item.due_date, today),
          ),
        );
      else
        toast.success(
          copy.schedule.done(
            offset ? copy.schedule.tomorrow : copy.schedule.today,
          ),
        );
    }
  };
  const fast = (offset: number) => {
    const label = offset ? copy.schedule.tomorrow : copy.scheduleModes.today;
    return (
      <button
        className="line-when"
        disabled={blocked || full(offset)}
        onClick={() => {
          peek(false);
          void schedule(offset);
        }}
        title={
          full(offset)
            ? copy.overview.fullLabel(label)
            : copy.overview.schedule(label)
        }
        aria-label={
          copy.overview.schedule(label) + copy.task.separator + item.title
        }
      >
        {label}
      </button>
    );
  };
  const link = item.url && (
    <a
      className="pool-url"
      href={item.url}
      target="_blank"
      rel="noreferrer"
      aria-label={copy.agenda.openLink + copy.task.separator + item.title}
      title={copy.agenda.openLink}
    >
      <ArrowUpRight aria-hidden />
      {!wide && <span>{copy.agenda.openLink}</span>}
    </a>
  );
  return (
    <li
      {...card}
      data-pool-line
      data-card="book"
      data-item={item.id}
      data-state="pooled"
      ref={setNode}
      style={dragStyle}
      {...(editing ? {} : listeners)}
      className={cn(
        "q-task pool-line",
        dragClass,
        card.className,
        dimmed && "opacity-40",
        flick && "can-flick",
        isIdea && "memo-line",
      )}
    >
      <FlickRow
        enabled={flick}
        complete={toggle}
        blocked={blocked}
        action={() => show("menu")}

        schedule={{
          to: (offset) => void schedule(offset),
          todayFull: full(0),
          tomorrowFull: full(1),
        }}
      >
        <div className="task-core">
          {(!isIdea || flick || !wide) && (
            <button
              className="q-check"
              data-check
              role="checkbox"
              aria-checked="false"
              aria-label={copy.task.complete + copy.task.separator + item.title}
              disabled={blocked}
              onClick={toggle}
            >
              <span>
                <Check strokeWidth={2.6} />
              </span>
            </button>
          )}
          <div className="q-body">
            <div className="pool-text">
              <div className="item-line">
                <Fold fold={fold} part="title">
                  <button
                    className="q-title"
                    title={copy.overview.edit}
                    disabled={blocked}
                    onClick={() => show("inline")}
                  >
                    <SourceIcon item={item} />
                    {item.title}
                  </button>
                </Fold>
                <FoldToggle fold={fold} />
              </div>
              {wide && link}
              {wide && (
                <div className="line-mobile">
                  <Popover open={popup} onOpenChange={peek}>
                    <PopoverTrigger
                      className="line-popup"
                      title={copy.overview.actions}
                      disabled={blocked}
                      aria-label={
                        copy.overview.actions + copy.task.separator + item.title
                      }
                    >
                      {plan ? <CalendarPlus /> : <Ellipsis />}
                    </PopoverTrigger>
                    <PopoverContent
                      className="mobile-actions"
                      align="end"
                      sideOffset={5}
                      collisionPadding={12}
                    >
                      <div className="pool-actions">
                        {fast(0)}
                        {fast(1)}
                        <button
                          onClick={() => {
                            peek(false);
                            show("schedule");
                          }}
                        >
                          {copy.datePicker.empty}
                        </button>
                        <button
                          onClick={() => {
                            peek(false);
                            show("menu");
                          }}
                        >
                          {copy.agenda.more}
                        </button>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              )}
            </div>
            {!wide ||
            summary ||
            item.target_count > 0 ||
            checks.length > 0 ||
            expired ||
            due ||
            item.renew_count ||
            item.return_count ? (
              <div className="pool-notes">
                {(expired || due) && (
                  <button
                    className="pooled-due"
                    disabled={blocked}
                    onClick={() => show("history")}
                  >
                    {[due, expired && copy.pools.meta.expired]
                      .filter(Boolean)
                      .join(" · ")}
                  </button>
                )}
                {item.target_count > 0 && (
                  <button
                    className="pooled-progress"
                    disabled={blocked}
                    onClick={() => show("edit")}
                    aria-label={copy.overview.progress}
                  >
                    {item.done_count} / {item.target_count}
                  </button>
                )}
                {checks.length > 0 && (
                  <button
                    className="pooled-checks"
                    aria-expanded={expanded}
                    onClick={() => expand(!expanded)}
                  >
                    <ListChecks />
                    {checks.filter((c) => c.checked).length} / {checks.length}
                  </button>
                )}
                {Boolean(item.return_count) && (
                  <button disabled={blocked} onClick={() => show("history")}>
                    {copy.overview.returned(item.return_count)}
                  </button>
                )}
                {Boolean(item.renew_count) && (
                  <button disabled={blocked} onClick={() => show("history")}>
                    {copy.pools.meta.renewed(item.renew_count)}
                  </button>
                )}
                {!expanded && summary && (
                  <button
                    className="pool-summary"
                    title={copy.agenda.expandNote}
                    onClick={() => expand(true)}
                  >
                    {summary.text}
                  </button>
                )}

                {!wide && (
                  <>
                    {link}
                    <button
                      type="button"
                      className="phone-plan"
                      aria-label={
                        copy.schedule.button + copy.task.separator + item.title
                      }
                      disabled={blocked}
                      onClick={() => show("schedule")}
                    >
                      <CalendarPlus aria-hidden />
                      {copy.overview.plan}
                    </button>
                    <button
                      type="button"
                      className="phone-more"
                      aria-label={
                        copy.pools.more + copy.task.separator + item.title
                      }
                      disabled={blocked}
                      onClick={() => show("menu")}
                    >
                      <Ellipsis aria-hidden />
                    </button>
                  </>
                )}
              </div>
            ) : null}
            {expanded && (
              <div className="q-note-open">
                <NoteText
                  text={item.note}
                  disabled={blocked}
                  onToggle={(index) => {
                    const value = toggleCheck(item.note, index);
                    if (value !== null) void edit({ note: value });
                  }}
                />
                <button
                  className="q-collapse-note"
                  onClick={() => expand(false)}
                >
                  {copy.fold.collapse}
                  <ChevronUp />
                </button>
              </div>
            )}
          </div>
        </div>
      </FlickRow>
      {editing && (
        <Dialog open onOpenChange={(v) => !v && show(null)}>
          <DialogContent className="add-dialog lane-editor">
            <DialogTitle>{copy.overview.edit}</DialogTitle>
            <DialogDescription className="sr-only">
              {copy.overview.editHint}
            </DialogDescription>
            <LineEditor
              item={item}
              board={board}
              show={show}
              busy={blocked}
              save={edit}
            />
          </DialogContent>
        </Dialog>
      )}
      {open === "schedule" ? (
        <ScheduleDialog
          {...ctx}
          item={item}
          scheduleItems={items}
          onClose={() => show(null)}
        />
      ) : (
        open &&
        open !== "inline" && (
          <PoolItemActions
            {...ctx}
            start={open}
            item={item}
            onComplete={toggle}
            onClose={() => show(null)}
          />
        )
      )}
    </li>
  );
}
function LineEditor({
  item,
  board: { today, settings },
  show,
  save,
  busy,
}: Props & {
  show: (target: Action | null) => void;
  save: (value: { title: string; note: string }) => Promise<boolean>;
  busy: boolean;
}) {
  const [title, setTitle] = useState(item.title),
    [note, setNote] = useState(item.note);
  async function finish(next: Action | null = null) {
    if (busy || !title.trim()) return;
    if (
      (title === item.title && note === item.note) ||
      (await save({ title, note }))
    )
      show(next);
  }
  return (
    <form
      className="q-editor pool-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void finish();
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === "Escape") {
          e.preventDefault();
          show(null);
        }
        if (
          e.key === "Enter" &&
          (e.ctrlKey ||
            e.metaKey ||
            (!e.shiftKey &&
              e.target === e.currentTarget.querySelector("textarea") &&
              item.pool !== "idea" &&
              !item.title.includes("\n")))
        ) {
          e.preventDefault();
          void finish();
        }
      }}
    >
      <textarea
        autoFocus
        rows={Math.min(6, title.split("\n").length)}
        aria-label={copy.overview.title}
        className="edit-pool-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onFocus={(e) => e.target.setSelectionRange(title.length, title.length)}
      />
      {(item.note || POOL_FIELDS[item.pool].note) && (
        <textarea
          aria-label={copy.today.note}
          placeholder={copy.agenda.addNote}
          rows={1}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      )}
      <PoolMeta
        item={item}
        today={today}
        settings={settings}
        onOpen={() => void finish("history")}
      />
      <div className="q-edit-tools">
        <button
          type="button"
          className="q-icon"
          aria-label={copy.schedule.button}
          title={copy.schedule.button}
          onClick={() => void finish("schedule")}
        >
          <CalendarPlus />
        </button>
        <button
          type="button"
          className="q-icon"
          aria-label={copy.overview.changePool}
          title={copy.overview.changePool}
          onClick={() => void finish("edit")}
        >
          <Settings2 />
        </button>
        <button
          type="button"
          className="q-icon"
          aria-label={copy.task.more}
          title={copy.task.more}
          onClick={() => void finish("menu")}
        >
          <Ellipsis />
        </button>
        <button type="button" className="q-cancel" onClick={() => show(null)}>
          {copy.composer.cancel}
        </button>
        <button
          className="q-save"
          disabled={busy || !title.trim()}
          type="submit"
        >
          {copy.pools.save}
        </button>
      </div>
    </form>
  );
}
