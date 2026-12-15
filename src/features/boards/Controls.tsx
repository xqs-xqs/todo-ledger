import { copy } from "@/copy";
import { useContext, useId, type ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";
import { Repeat2 } from "lucide-react";
import { DragStateContext } from "@/features/drag/state";
import { capacityStatus, describe, isFull, ratio, type Section } from "./model";

export function Amount({ s }: { s: Section }) {
  return (
    <span
      className="book-count"
      data-full={isFull(s) || undefined}
      title={describe(s)}
    >
      <span>{s.count}</span>
      {s.limit !== null && (
        <>
          <i>/</i>
          {s.limit}
        </>
      )}
      {s.limit === null && copy.overview.activeUnit}
      {isFull(s) && <b>{capacityStatus(s, true)}</b>}
    </span>
  );
}
export function Ring({ s }: { s: Section }) {
  return s.limit === null ? (
    <Repeat2 className="book-ring cycle" aria-hidden />
  ) : (
    <svg
      className="book-ring"
      data-full={isFull(s) || undefined}
      viewBox="0 0 28 28"
      strokeWidth="3"
      fill="none"
      aria-hidden
    >
      <circle cx="14" cy="14" r="11.5" stroke="var(--q-ring)" opacity=".44" />
      <circle
        className="ring-value"
        cx="14"
        cy="14"
        r="11.5"
        stroke="currentColor"
        pathLength="100"
        strokeDasharray={100 * ratio(s) + " 100"}
        strokeLinecap={s.count ? "round" : "butt"}
        transform="rotate(-90 14 14)"
      />
    </svg>
  );
}
export function DropKey({
  s,
  choose,
  children,
}: {
  s: Section;
  choose: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const { dragged, verdict } = useContext(DragStateContext);
  const { setNodeRef, isOver } = useDroppable({
    id: "jump:" + id,
    data: { list: s.list, shortcut: true },
    disabled: !s.list,
  });
  const over = dragged && isOver && s.list ? verdict(dragged, s.list) : null;
  return (
    <button
      className="book-jump"
      ref={setNodeRef}
      data-key={s.id}
      data-drop={over}
      onClick={choose}
      title={describe(s)}
      aria-label={describe(s)}
    >
      {children}
    </button>
  );
}
