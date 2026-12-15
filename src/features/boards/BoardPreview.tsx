import { DragOverlay, useDndContext, type Modifier } from "@dnd-kit/core";
import { useContext } from "react";
import { createPortal } from "react-dom";
import { ArrowRight } from "lucide-react";
import { draggedTitle, type ListRef } from "@/features/drag/lists";
import { DragStateContext } from "@/features/drag/state";
import { copy } from "@/copy";
import { shortLabel } from "@/features/appearance/dayLabels";

const width = 236;
// 只挪动预览，日期命中仍由原来的传感器和手指实际位置决定。
const abovePointer: Modifier = ({
  activatorEvent,
  overlayNodeRect,
  activeNodeRect,
  transform,
}) => {
  const rect = overlayNodeRect ?? activeNodeRect;
  if (!rect || !activatorEvent) return transform;
  const start =
    activatorEvent instanceof MouseEvent
      ? activatorEvent
      : "changedTouches" in activatorEvent
        ? (activatorEvent as TouchEvent).changedTouches[0]
        : undefined;
  if (!start) return transform;
  const x = start.clientX + transform.x,
    y = start.clientY + transform.y;
  const tray = document
    .querySelector(".transfer-tray")
    ?.getBoundingClientRect();
  const rowY =
    tray && tray.top > 0.5 * innerHeight && y >= tray.top - 4
      ? Math.max(14, tray.top - 63)
      : tray && tray.bottom < 0.5 * innerHeight && y < tray.bottom + 92
        ? Math.max(tray.bottom + 8, y + 37)
        : y > 94
          ? y - 85
          : y + 37;
  return {
    ...transform,
    x:
      Math.max(10, Math.min(innerWidth - width - 10, x - width / 2)) -
      rect.left,
    y: rowY - rect.top,
  };
};
export function BoardPreview() {
  const { dragged, verdict } = useContext(DragStateContext);
  const { over } = useDndContext();
  const to = over?.data.current?.list as ListRef | undefined;
  const day = to?.kind === "day" ? to : undefined;
  const status = dragged && to ? verdict(dragged, to) : null;
  return createPortal(
    <DragOverlay
      className="drag-preview calendar-drag"
      dropAnimation={null}
      modifiers={[abovePointer]}
    >
      {dragged && (
        <div className="calendar-token" style={{ width }} data-drop={status}>
          <span>{draggedTitle(dragged)}</span>
          {to && status && (
            <strong>
              <ArrowRight />
              {day
                ? shortLabel(day.date)
                : to.kind === "pool"
                  ? copy.pools.names[to.pool]
                  : ""}
              {status === "full" ? copy.overview.dragFull : ""}
            </strong>
          )}
        </div>
      )}
    </DragOverlay>,
    document.body,
  );
}
