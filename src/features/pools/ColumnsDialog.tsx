import { ChevronDown, ChevronUp, Columns3 } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copy } from "@/copy";
import { cn } from "@/lib/utils";

import {
  canHide,
  DEFAULT_LAYOUT,
  isDefaultLayout,
  isHidden,
  moveColumn,
  toggleColumn,
  type BoardColumnId,
  type GridColumnId,
} from "./boardColumns";
import { setBoardColumns, useBoardColumns } from "./useBoardColumns";

const columnName = (id: BoardColumnId) =>
  id === "recurring" ? copy.recurring.name : copy.pools.names[id];

const moveButtonId = (id: GridColumnId, delta: -1 | 1) =>
  `board-column-move-${id}-${delta < 0 ? "up" : "down"}`;

/** 看板缩略图右边的“调整列”按钮，点开弹窗。 */
export function ColumnsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground size-8 shrink-0"
        aria-label={copy.board.columns.open}
        title={copy.board.columns.open}
        onClick={() => setOpen(true)}
      >
        <Columns3 />
      </Button>
      {open && <ColumnsDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * 每列一行：勾掉就隐藏，上下箭头挪顺序，点了马上生效（看板就在弹窗后面，看得到变化）。
 * 灵感固定在最左边，只能隐藏；至少留一列。规则在 boardColumns.ts。
 */
export function ColumnsDialog({
  onClose,
  grouped,
}: {
  onClose: () => void;
  grouped?: boolean;
}) {
  const layout = useBoardColumns();

  function move(id: GridColumnId, delta: -1 | 1) {
    setBoardColumns(moveColumn(layout, id, delta));
    // 挪动时那一行在页面上换了位置，焦点会丢；挪到头上、尾上那个按钮变灰，焦点放到另一个上
    requestAnimationFrame(() => {
      const same = document.getElementById(moveButtonId(id, delta));
      const other = document.getElementById(moveButtonId(id, -delta as -1 | 1));
      (same instanceof HTMLButtonElement && !same.disabled
        ? same
        : other
      )?.focus();
    });
  }

  const row = (id: BoardColumnId, controls: ReactNode) => {
    const hidden = isHidden(layout, id);
    const locked = !hidden && !canHide(layout, id);
    const name = columnName(id);
    return (
      <li key={id} className="flex min-h-11 items-center gap-2 px-1">
        <label
          className="flex min-w-0 flex-1 items-center gap-3 py-1"
          title={locked ? copy.board.columns.lastVisible : undefined}
        >
          <input
            type="checkbox"
            className="accent-primary size-4 shrink-0"
            checked={!hidden}
            disabled={locked}
            aria-label={copy.board.columns.show(name)}
            onChange={() => setBoardColumns(toggleColumn(layout, id))}
          />
          <span
            className={cn("truncate", hidden && "text-muted-foreground")}
            aria-hidden
          >
            {name}
          </span>
        </label>
        {controls}
      </li>
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={grouped ? "group-settings" : undefined}
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            {grouped ? copy.overview.organize : copy.board.columns.title}
          </DialogTitle>
          <DialogDescription>
            {grouped ? copy.overview.organizeHint : copy.board.columns.hint}
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-[60dvh] divide-y overflow-y-auto">
          {row(
            "idea",
            <span className="text-muted-foreground shrink-0 pr-2 text-xs">
              {grouped ? copy.overview.fixed : copy.board.columns.ideaFixed}
            </span>,
          )}
          {layout.order.map((id, index) =>
            row(
              id,
              <div className="flex shrink-0">
                <Button
                  id={moveButtonId(id, -1)}
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  disabled={index === 0}
                  aria-label={copy.board.columns.moveUp(columnName(id))}
                  onClick={() => move(id, -1)}
                >
                  <ChevronUp />
                </Button>
                <Button
                  id={moveButtonId(id, 1)}
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  disabled={index === layout.order.length - 1}
                  aria-label={copy.board.columns.moveDown(columnName(id))}
                  onClick={() => move(id, 1)}
                >
                  <ChevronDown />
                </Button>
              </div>,
            ),
          )}
        </ul>
        <div className="flex justify-end">
          <Button
            variant="secondary"
            disabled={isDefaultLayout(layout)}
            onClick={() => setBoardColumns(DEFAULT_LAYOUT)}
          >
            {copy.board.columns.reset}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
