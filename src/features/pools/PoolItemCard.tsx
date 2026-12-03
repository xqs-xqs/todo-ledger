import { useState } from "react";

import { CheckButton } from "@/components/check-button";
import { Fold, FoldToggle } from "@/components/fold";
import { ItemTitle } from "@/components/item-title";
import { NoteText } from "@/components/note-text";
import { ProgressBar } from "@/components/progress-bar";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import type { DateString } from "@/domain/dates";
import { toggleCheck } from "@/domain/note";
import { editItem } from "@/domain/pools";
import type { Item, Settings } from "@/domain/types";
import type { DragHandle } from "@/features/drag/hooks";
import { useFold } from "@/hooks/useFold";
import { useSubmit } from "@/hooks/useSubmit";
import { cardOpenProps } from "@/lib/cardOpen";
import { cn } from "@/lib/utils";

import { ItemButtons } from "./ItemButtons";
import { PoolItemActions } from "./PoolItemActions";
import { PoolMeta } from "./PoolMeta";
import { useCompleteItem } from "./useCompleteItem";

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  /** 池子里的条目：换池时数名额 */
  items: readonly Item[];
  /** 日程里的任务，“安排到”数每天的名额；还没取到时按钮不能点 */
  scheduleItems: readonly Item[] | undefined;
  /** 能拖：看板里拖进日程、拖到别的池子，列表里拖着排顺序（手机上长按） */
  drag?: DragHandle;
  /**
   * 看板的格子窄：右边两个按钮平时不显示，鼠标移到卡片上、或者键盘聚焦到卡片里时才出现在右上角，
   * 标题能用满整行。手机上一直显示（没有悬停）。
   */
  compact?: boolean;
}

/**
 * 池子里的一条：勾选完成（提示里可以撤销），标题、备注（超过 6 行折叠，列表和清单按格式显示、清单能点着勾，v0.4）、“入池 · 已放 · 续期 · 曾放回”一行（过期的标橙）；有链接的标题点了在新窗口打开。
 * 右上角“安排到”（排进今天、明天或某一天）和“更多操作”（编辑、换池、放弃），浮在角上，
 * 标题第二行起和备注占满宽度（v0.4）。
 * 点卡片空白处直接打开编辑，和“更多操作 → 编辑”是同一个（v0.5 1.1）；点那一行小字打开操作记录（v0.5 2.3）。
 */
export function PoolItemCard({
  item,
  today,
  settings,
  items,
  scheduleItems,
  drag,
  compact = false,
}: Props) {
  const { complete, busy } = useCompleteItem(settings);
  const fold = useFold(item.id);
  // 勾备注里的清单（v0.4）：算编辑，带版本号；离线时不能点
  const { run, busy: submitting } = useSubmit();
  const offline = useOffline();
  async function check(line: number) {
    const note = toggleCheck(item.note, line);
    if (note === null) return;
    const ctx = { now: new Date(), settings, items };
    await run(editItem(item, { note }, ctx), {
      retry: () => void check(line),
    });
  }
  // 打开着的“更多操作”从哪一步开始：点卡片是编辑，点那一行小字是操作记录
  const [opened, setOpened] = useState<"edit" | "history" | null>(null);
  // 离线时只能看（v0.2），和“更多操作”一样不能点开
  const open = cardOpenProps(offline ? undefined : () => setOpened("edit"));
  const buttons = (
    <ItemButtons
      item={item}
      today={today}
      settings={settings}
      items={items}
      scheduleItems={scheduleItems}
    />
  );

  return (
    <li
      ref={drag?.ref}
      {...drag?.listeners}
      style={drag?.style}
      tabIndex={open.tabIndex}
      onClick={open.onClick}
      onKeyDown={open.onKeyDown}
      className={cn(
        "bg-card text-card-foreground flex items-start gap-3 rounded-xl border p-3",
        open.className,
        compact && "group relative",
        drag?.className,
        drag?.dimmed && "opacity-40",
      )}
    >
      <CheckButton
        checked={false}
        label={copy.pools.complete}
        disabled={busy}
        onClick={() => void complete(item)}
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        {!compact && (
          // 浮在右上角：标题第一行让开它们，第二行起和备注一起占满宽度（v0.4）
          <div className="float-right my-0 ml-1 flex">{buttons}</div>
        )}
        <Fold fold={fold} part="title">
          <ItemTitle item={item} />
        </Fold>
        {item.note && (
          <Fold
            fold={fold}
            part="note"
            className="text-muted-foreground text-sm"
          >
            <NoteText
              text={item.note}
              onToggle={offline ? undefined : (line) => void check(line)}
              disabled={submitting}
            />
          </Fold>
        )}
        <FoldToggle fold={fold} />
        <ProgressBar item={item} />
        <PoolMeta
          item={item}
          today={today}
          settings={settings}
          onOpen={() => setOpened("history")}
        />
      </div>
      {compact && (
        <div
          className={cn(
            "bg-card absolute top-1.5 right-1.5 flex rounded-lg shadow-xs transition-opacity [&>button]:m-0",
            "pointer-events-none opacity-0 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100",
          )}
        >
          {buttons}
        </div>
      )}
      {opened && (
        <PoolItemActions
          item={item}
          today={today}
          settings={settings}
          items={items}
          start={opened}
          onClose={() => setOpened(null)}
        />
      )}
    </li>
  );
}
