import { copy } from "@/copy";

import { Amount, Ring } from "./Controls";
import { Lane } from "./Lane";
import {
  describe,
  isFull,
  weekdayName,
  type Board,
  type Section,
} from "./model";

// 目录只负责定位，所有日期和池子始终留在同一份可滚动的列表里。
function jump(section: Section) {
  const group = document.getElementById("section-" + section.id);
  group?.focus({ preventScroll: true });
  group?.scrollIntoView({ block: "start", behavior: "instant" });
}

export function PhoneIndex({
  sections,
  week,
  style,
}: {
  sections: Section[];
  week: boolean;
  style: Board["style"];
}) {
  if (!sections.length) return null;
  return (
    <nav
      className={week ? "week-index" : "pool-index"}
      id={week ? "week-index" : "pool-index"}
      aria-label={week ? copy.overview.dayIndex : copy.overview.poolIndex}
      tabIndex={-1}
    >
      {sections.map((s, index) => (
        <button
          type="button"
          key={s.id}
          aria-controls={"section-" + s.id}
          aria-label={describe(s)}
          aria-current={week && index === 0 ? "date" : undefined}
          data-full={isFull(s) || undefined}
          onClick={() => jump(s)}
        >
          {week ? (
            <>
              <span>{weekdayName(s.id)}</span>
              <time dateTime={s.id}>{Number(s.id.slice(-2))}</time>
              <small>
                {s.count}/{s.limit}
              </small>
            </>
          ) : (
            <>
              {style === "flick" && <Ring s={s} />}
              <span>{s.title}</span>
              <Amount s={s} />
            </>
          )}
        </button>
      ))}
    </nav>
  );
}

export function PhoneBoard({ board }: { board: Board }) {
  const week = board.view === "week";
  const sections = week ? board.days : board.pools;
  return (
    <>
      <PhoneIndex sections={sections} week={week} style={board.style} />
      {sections.map((s) => (
        <Lane key={s.id} s={s} board={board} />
      ))}
    </>
  );
}
