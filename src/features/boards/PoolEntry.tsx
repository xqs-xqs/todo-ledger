import { useRef, useState } from "react";
import { CirclePlus, CornerDownLeft, NotebookPen, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { copy } from "@/copy";

import { pendingItems, useOutbox } from "@/data/outbox";
import { countInPool } from "@/domain/pools";
import type { Pool } from "@/domain/types";
import { NewPoolItemForm } from "@/features/pools/NewPoolItemForm";
import { usePoolAdd } from "@/features/pools/usePoolAdd";
import { useSubmit } from "@/hooks/useSubmit";
import { createLines } from "@/domain/lines";
import { useLineDraft } from "@/features/appearance/useLineDraft";
import type { Board } from "./model";
interface Props {
  pool: Pool;
  board: Board;
  close?: () => void;
  autoFocus?: boolean;
}
export function PoolEntry({ pool, board, close, autoFocus }: Props) {
  const { settings, pooled, today, style } = board;
  const ink = style === "ink";
  const name = copy.pools.names[pool];
  const {
    value,
    setValue: setText,
    lines,
    warning,
    prepare,
  } = useLineDraft("capture:" + style + ":" + pool);
  const [details, detail] = useState(false);
  const [together, join] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const many = ink && lines.length > 1 && !together;
  const entries = [...pooled, ...pendingItems(useOutbox())];
  const left = Math.max(
    0,
    settings.pool_limits[pool] - countInPool(entries, pool),
  );
  const exceeds = many && (Boolean(warning) || lines.length > left);
  const { run, submitting } = useSubmit();
  function clear() {
    setText("");
    join(false);
    detail(false);
    if (!ink && close) close();
    else
      requestAnimationFrame(() =>
        input.current?.focus({ preventScroll: true }),
      );
  }
  const { add, busy, dialog } = usePoolAdd({
    settings,
    items: pooled,
    onAdded: clear,
  });
  const pending = busy || submitting;
  const block = pending || !lines.length || exceeds;
  async function save() {
    if (block) return;
    if (many) {
      const result = createLines(
        prepare(),
        { kind: "pool", pool },
        { now: new Date(), settings, items: entries },
      );
      if (await run(result)) {
        toast.success(copy.overview.added(name, lines.length));
        clear();
      }
    } else {
      await add({ pool, ...prepare(true)[0]! });
    }
  }
  const begin = () => input.current?.focus();
  const hint =
    pool === "idea" ? copy.overview.idea : copy.overview.addPool(name);
  return (
    <>
      <div
        className="pool-entry"
        data-filled={Boolean(value)}
        data-batch={many}
      >
        <div className="entry-write">
          <button
            className="entry-symbol"
            aria-label={copy.overview.write(name)}
            title={hint}
            onClick={begin}
          >
            {ink ? <CirclePlus /> : <Plus />}
          </button>
          <textarea
            ref={input}
            data-writing
            autoFocus={autoFocus}
            aria-label={hint}
            placeholder={
              ink && (pool !== "idea" || !!close)
                ? hint + copy.overview.paste
                : hint
            }
            rows={1}
            readOnly={pending}
            value={value}
            onChange={(e) => {
              setText(e.target.value);
              if (!e.target.value.includes("\n")) join(false);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Escape") {
                e.preventDefault();
                e.currentTarget.blur();
                close?.();
              }
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !(pool === "idea" && !ink && !e.ctrlKey && !e.metaKey)
              ) {
                e.preventDefault();
                void save();
              }
            }}
          />
          {!many && (
            <button
              className="entry-expand"
              disabled={pending}
              aria-label={copy.overview.details(name)}
              title={copy.overview.detailForm}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => detail(true)}
            >
              <NotebookPen />
            </button>
          )}
          {close && (
            <button
              className="entry-close"
              disabled={pending}
              aria-label={copy.overview.close}
              onClick={close}
            >
              <X />
            </button>
          )}
        </div>
        <div className="entry-commit">
          <span role="status" data-limit={exceeds}>
            {exceeds ? (
              (warning ?? copy.composer.capacity(left))
            ) : !left ? (
              copy.overview.replace
            ) : ink && lines.length > 1 ? (
              <button disabled={pending} onClick={() => join((v) => !v)}>
                {many ? copy.overview.merge : copy.overview.split}
              </button>
            ) : ink ? (
              copy.composer.onePerLine
            ) : pool === "idea" ? (
              copy.overview.lineBreak
            ) : (
              copy.overview.room(left)
            )}
          </span>
          {ink && (
            <button
              disabled={pending}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const el = input.current;
                if (!el) return;
                const start = el.selectionStart;
                setText(
                  value.slice(0, start) + "\n" + value.slice(el.selectionEnd),
                );
                el.focus();
                requestAnimationFrame(() =>
                  el.setSelectionRange(start + 1, start + 1),
                );
              }}
            >
              {copy.agenda.lineBreak}
            </button>
          )}
          <button
            className="write-confirm"
            disabled={block}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void save()}
          >
            {many
              ? copy.composer.addLines(lines.length)
              : pool === "idea"
                ? copy.pools.ideas.add
                : copy.today.add}
            <CornerDownLeft />
          </button>
        </div>
      </div>
      {dialog}
      {details && (
        <Dialog open onOpenChange={detail}>
          <DialogContent className="add-dialog">
            <DialogTitle>{copy.overview.addPool(name)}</DialogTitle>
            <DialogDescription className="sr-only">
              {copy.overview.fillIn}
            </DialogDescription>
            <NewPoolItemForm
              draftKey={"capture-details:" + style + ":" + pool}
              pool={pool}
              today={today}
              settings={settings}
              items={pooled}
              seededTitle={value}
              onSeedChange={setText}
              onAdded={clear}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
