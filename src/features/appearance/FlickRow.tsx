import { copy } from "@/copy";
import {
  useState,
  useRef,
  useEffect,
  useContext,
  type ReactNode,
  type TouchEvent,
} from "react";
import {
  Check,
  CalendarDays,
  Ellipsis,
  CalendarCheck,
  CalendarClock,
} from "lucide-react";
import { DragStateContext } from "@/features/drag/state";
import type { Step } from "@/features/today/TaskActions";
interface Props {
  enabled: boolean;
  complete: () => void;
  action: (step: Step) => void;
  blocked: boolean;
  children: ReactNode;
  schedule?: {
    to: (offset: number) => void;
    todayFull: boolean;
    tomorrowFull: boolean;
  };
}
export function FlickRow({ enabled, ...props }: Props) {
  if (!enabled) return props.children;
  return <SwipeActions {...props} />;
}

type Start = {
  x: number;
  y: number;
  ms: number;
  delta: number;
  locked: boolean;
  silent: boolean;
};
function SwipeActions({
  children,
  complete,
  blocked,
  action,
  schedule,
}: Omit<Props, "enabled">) {
  const [reveal, open] = useState<"move" | "finish" | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const touch = useRef<Start | null>(null);
  const last = useRef(0);
  const { dragged } = useContext(DragStateContext);
  useEffect(() => {
    if (!reveal) return;
    function off(event: PointerEvent) {
      if (!holder.current?.contains(event.target as Node)) open(null);
    }
    function esc(event: KeyboardEvent) {
      if (event.key === "Escape") open(null);
    }
    document.addEventListener("pointerdown", off);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", off);
      window.removeEventListener("keydown", esc);
    };
  }, [reveal]);
  function restore() {
    const host = holder.current;
    if (host) {
      host.style.removeProperty("--drag-x");
      delete host.dataset.gliding;
      delete host.dataset.commit;
    }
    touch.current = null;
  }
  function begin(x: number, y: number, ms: number) {
    touch.current = {
      x,
      y,
      ms,
      locked: false,
      delta: 0,
      silent: matchMedia("(prefers-reduced-motion:reduce)").matches,
    };
  }
  function start(e: TouchEvent<HTMLDivElement>) {
    const finger = e.touches[0];
    const target = e.target;
    if (
      !finger ||
      e.touches.length !== 1 ||
      blocked ||
      dragged ||
      !(target instanceof Element) ||
      !e.currentTarget.contains(target) ||
      target.closest(
        "a, .q-indicators, .q-note-open, .q-check, input, textarea, [role=dialog], [data-slot=popover-content]",
      )
    )
      return;
    begin(finger.clientX, finger.clientY, e.timeStamp);
  }
  function move(e: TouchEvent<HTMLDivElement>) {
    const finger = e.touches[0];
    if (!finger || e.touches.length !== 1) return restore();
    track(finger.clientX, finger.clientY, e.timeStamp);
  }
  function track(clientX: number, clientY: number, ms: number) {
    const t = touch.current,
      host = holder.current;
    if (!t || !host) return;
    if (dragged || blocked) return restore();
    const x = clientX - t.x,
      y = clientY - t.y;
    if (!t.locked) {
      if (Math.abs(y) > 9 && Math.abs(y) > Math.abs(x) * 0.7) return restore();
      if (Math.abs(x) < 9) return;
      if (ms - t.ms > 290 || Math.abs(y) > Math.abs(x) * 0.72) return restore();
      t.locked = true;
    }
    t.delta = x;
    if (t.silent) return;
    const delta = x + (reveal === "move" ? -132 : reveal === "finish" ? 72 : 0);
    const bound = delta > 0 ? 108 : 132;
    const dx =
      Math.sign(delta) *
      Math.min(
        bound + 14,
        Math.abs(delta) > bound
          ? bound + (Math.abs(delta) - bound) * 0.13
          : Math.abs(delta),
      );
    host.dataset.gliding = delta > 0 ? "finish" : "move";
    host.dataset.commit = String(!reveal && x > 98);
    host.style.setProperty("--drag-x", dx + "px");
  }
  function end() {
    const t = touch.current;
    restore();
    if (!t?.locked || dragged || blocked) return;
    last.current = performance.now();
    if (reveal) {
      if (
        (reveal === "move" && t.delta > 18) ||
        (reveal === "finish" && t.delta < -18)
      )
        open(null);
      return;
    }
    if (t.delta > 98) {
      complete();
      return;
    }
    open(t.delta < -34 ? "move" : t.delta > 34 ? "finish" : null);
  }
  return (
    <div
      className="glider"

      data-reveal={reveal || "closed"}
      ref={holder}
    >
      <div className="glide-well" aria-hidden={!reveal}>
        <button
          disabled={blocked}
          className="glide-finish"
          tabIndex={reveal === "finish" ? 0 : -1}
          onClick={() => {
            open(null);
            complete();
          }}
        >
          <Check />
          {copy.task.complete}
        </button>
        <button
          disabled={blocked || schedule?.todayFull}
          className="glide-move"
          tabIndex={reveal === "move" ? 0 : -1}
          onClick={() => {
            open(null);
            if (schedule) schedule.to(0);
            else action({ kind: "move" });
          }}
        >
          {schedule ? (
            <>
              <CalendarCheck />
              {schedule.todayFull
                ? copy.agenda.todayFull
                : copy.scheduleModes.today}
            </>
          ) : (
            <>
              <CalendarDays />
              {copy.agenda.move}
            </>
          )}
        </button>
        <button
          disabled={blocked || schedule?.tomorrowFull}
          className="glide-more"
          tabIndex={reveal === "move" ? 0 : -1}
          onClick={() => {
            open(null);
            if (schedule) schedule.to(1);
            else action({ kind: "menu" });
          }}
        >
          {schedule ? (
            <>
              <CalendarClock />
              {schedule.tomorrowFull
                ? copy.agenda.tomorrowFull
                : copy.schedule.tomorrow}
            </>
          ) : (
            <>
              <Ellipsis />
              {copy.agenda.more}
            </>
          )}
        </button>
      </div>
      <div
        className="glide-face"
        onTouchStart={start}
        onTouchMove={move}
        onTouchCancel={restore}
        onTouchEnd={end}
        onClickCapture={(e) => {
          if (e.target instanceof Node && e.currentTarget.contains(e.target)) {
            if (last.current > 0 && performance.now() - last.current < 230) {
              e.stopPropagation();
              e.preventDefault();
              return;
            }
            if (reveal) {
              e.stopPropagation();
              e.preventDefault();
              open(null);
            }
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
