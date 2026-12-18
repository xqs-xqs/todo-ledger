import { copy } from "@/copy";
import { Repeat2 } from "lucide-react";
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
