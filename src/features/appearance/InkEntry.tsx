import { useRef, useState } from "react";
import { CirclePlus, CornerDownLeft, NotebookPen } from "lucide-react";
import { toast } from "sonner";
import { copy } from "@/copy";
import { countOnDay } from "@/domain/schedule";

import { useSubmit } from "@/hooks/useSubmit";
import { pendingItems, useOutbox } from "@/data/outbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { NewTaskForm } from "@/features/today/NewTaskForm";
import type { TaskContext } from "./QuietTask";
import { createLines } from "@/domain/lines";
import { useLineDraft } from "./useLineDraft";

export function InkEntry({
  context,
  date,
}: {
  context: TaskContext;
  date: string;
}) {
  const { value, setValue, lines, warning, prepare } = useLineDraft(
    "draft:ink:" + date,
  );
  const [details, openDetails] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const { items, settings } = context;
  const entries = [...items, ...pendingItems(useOutbox())];
  const left = Math.max(0, settings.daily_limit - countOnDay(entries, date));

  const many = lines.length > 1;
  const tooMany = Boolean(warning) || lines.length > left;
  const { add, run, submitting } = useSubmit();
  const saving = useRef(false);
  async function save() {
    if (!lines.length || saving.current || tooMany) return;
    const result = createLines(
      prepare(),
      { kind: "day", date },
      { items: entries, settings, now: new Date() },
    );
    saving.current = true;
    try {
      if (!(many ? await run(result) : await add(result))) return;
      if (many) toast.success(copy.composer.addedLines(lines.length));
      setValue("");
      box.current?.focus({ preventScroll: true });
      requestAnimationFrame(() =>
        box.current?.scrollIntoView({ block: "nearest" }),
      );
    } finally {
      saving.current = false;
    }
  }
  function newLine() {
    const el = box.current;
    if (!el) return;
    const start = el.selectionStart;
    setValue(value.slice(0, start) + "\n" + value.slice(el.selectionEnd));
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(start + 1, start + 1));
  }
  return (
    <div
      className="ink-entry"
      data-occupied={Boolean(value)}
      data-full={tooMany}
    >
      <div className="ink-write">
        <CirclePlus aria-hidden />
        <textarea
          ref={box}
          data-writing
          aria-label={copy.agenda.write}
          placeholder={copy.agenda.placeholder}
          rows={Math.min(9, value.split("\n").length)}
          value={value}
          readOnly={submitting}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "Escape") {
              e.preventDefault();
              e.currentTarget.blur();
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void save();
            }
          }}
        />
        {!many && (
          <button
            className="ink-extra"
            disabled={submitting}
            aria-label={copy.composer.details}
            title={copy.agenda.details}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => openDetails(true)}
          >
            <NotebookPen />
          </button>
        )}
      </div>
      <div className="ink-commit">
        <span role="status">
          {warning ??
            (tooMany || !left
              ? copy.composer.capacity(left)
              : many
                ? copy.composer.available(left)
                : copy.composer.onePerLine)}
        </span>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          disabled={submitting}
          onClick={newLine}
        >
          {copy.agenda.lineBreak}
        </button>
        <button
          className="commit-write"
          disabled={submitting || !lines.length || tooMany}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void save()}
        >
          {many ? copy.composer.addLines(lines.length) : copy.today.add}
          <CornerDownLeft />
        </button>
      </div>
      {details && (
        <Dialog open onOpenChange={openDetails}>
          <DialogContent className="add-dialog">
            <DialogTitle>{copy.composer.add}</DialogTitle>
            <DialogDescription className="sr-only">
              {copy.agenda.taskDetails}
            </DialogDescription>
            <NewTaskForm
              {...context}
              initialDate={date}
              seededTitle={value}
              onSeedChange={setValue}
              onAdded={() => {
                setValue("");
                openDetails(false);
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
