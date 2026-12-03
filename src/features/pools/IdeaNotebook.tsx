import { useRef, useState, type KeyboardEvent } from "react";

import { Fold, FoldToggle } from "@/components/fold";
import { NoteText } from "@/components/note-text";
import { ProgressBar } from "@/components/progress-bar";
import { StatusMessage } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import { newRecordId } from "@/data/ids";
import type { DateString } from "@/domain/dates";
import { editItem, poolList } from "@/domain/pools";
import type { Item, Settings } from "@/domain/types";
import {
  useArranged,
  useDraggableCard,
  type DragHandle,
} from "@/features/drag/hooks";
import type { ListRef } from "@/features/drag/lists";
import { SortableList } from "@/features/drag/SortableList";
import { useRestoredState } from "@/hooks/useRestoredState";
import { useFold } from "@/hooks/useFold";
import { useSubmit } from "@/hooks/useSubmit";
import { hasStrings } from "@/lib/devicePrefs";
import { cn } from "@/lib/utils";

import { ItemButtons } from "./ItemButtons";
import { PoolItemActions } from "./PoolItemActions";
import { PoolMeta } from "./PoolMeta";
import { useCompleteItem } from "./useCompleteItem";
import { usePoolAdd } from "./usePoolAdd";

interface Props {
  today: DateString;
  settings: Settings;
  /** 池子里的条目 */
  items: readonly Item[];
  scheduleItems: readonly Item[] | undefined;
  /** 每条能拖（只能在 BoardDnd 里面用）：看板里拖进日程或别的池子，也能拖着排顺序（手机上长按） */
  draggable?: boolean;
}

const IDEAS: ListRef = { kind: "pool", pool: "idea" };

const newDraft = () => ({ id: newRecordId(), text: "" });
const isDraft = (value: unknown) => hasStrings(value, ["id", "text"]);

/** Ctrl / ⌘ + Enter：多行输入里换行用 Enter，提交用这个 */
const isSubmitKey = (event: KeyboardEvent) =>
  event.key === "Enter" && (event.ctrlKey || event.metaKey);

/**
 * 存上之后输入框里还剩什么：连着记的时候，上一条还在提交，人已经接着往后打字了，
 * 只去掉存上的那段，后面新打的留着。框里的内容被改得对不上时整段留着，不替人删。
 */
function remainingText(current: string, saved: string): string {
  return current.startsWith(saved)
    ? current.slice(saved.length).replace(/^\s+/, "")
    : current;
}

/**
 * 灵感记事本：顶部一个多行输入框，记下后留在框里接着记；下面按入池时间倒序排，新的在上，
 * 点一条就地编辑。灵感没有勾选框，完成、换池、放弃在“更多操作”里，排进日程用“安排到”。
 */
export function IdeaNotebook({
  today,
  settings,
  items,
  scheduleItems,
  draggable = false,
}: Props) {
  // 写了一半的，关掉程序再打开还在；提交前定好的 id 也存着，重试时沿用
  const [draft, setDraft] = useRestoredState("draft:idea", newDraft, isDraft);
  const { id, text } = draft;
  const input = useRef<HTMLTextAreaElement>(null);
  const { add, busy, dialog } = usePoolAdd({
    settings,
    items,
    onAdded: (saved) => {
      const next = newRecordId();
      setDraft((current) => ({
        id: next,
        text: remainingText(current.text, saved.title),
      }));
      // 连着记下一条，不用再点输入框
      input.current?.focus();
    },
  });
  // 刚在看板里拖着排完、还在提交时，按拖到的顺序显示
  const ideas = useArranged(IDEAS, poolList(items, "idea"));
  const submit = () => {
    if (!busy) void add({ id, pool: "idea", title: text });
  };

  return (
    <>
      <form
        className="bg-card space-y-2 rounded-xl border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Textarea
          ref={input}
          aria-label={copy.pools.titleLabels.idea}
          placeholder={copy.pools.ideas.placeholder}
          rows={3}
          value={text}
          onChange={(event) =>
            setDraft((current) => ({ ...current, text: event.target.value }))
          }
          onKeyDown={(event) => {
            if (isSubmitKey(event)) {
              event.preventDefault();
              submit();
            }
          }}
        />
        <div className="flex justify-end">
          <Button type="submit" disabled={busy}>
            {copy.pools.ideas.add}
          </Button>
        </div>
      </form>
      {dialog}

      {ideas.length === 0 ? (
        <StatusMessage text={copy.pools.ideas.empty} />
      ) : draggable ? (
        <SortableList list={IDEAS} items={ideas}>
          <ul className="bg-card text-card-foreground divide-y rounded-xl border">
            {ideas.map((item) => (
              <DraggableIdeaEntry
                key={item.id}
                {...{ item, today, settings, items, scheduleItems }}
              />
            ))}
          </ul>
        </SortableList>
      ) : (
        <ul className="bg-card text-card-foreground divide-y rounded-xl border">
          {ideas.map((item) => (
            <IdeaEntry
              key={item.id}
              {...{ item, today, settings, items, scheduleItems }}
            />
          ))}
        </ul>
      )}
    </>
  );
}

type EntryProps = Omit<Props, "draggable"> & { item: Item; drag?: DragHandle };

function DraggableIdeaEntry(props: Omit<EntryProps, "drag">) {
  const drag = useDraggableCard(props.item, IDEAS);
  return <IdeaEntry {...props} drag={drag} />;
}

/**
 * 记事本里的一条：平时是一段文字，点了变成输入框，保存或取消（Esc）后变回来。
 * 超过 6 行折叠，下面“展开 / 收起”在正文外面，点它不进入编辑（v0.4）。
 * 在看板里能拖，正在编辑时不能（不然在输入框里拖着选字会把它拖走）。
 * 点“入池 · 已放”那一行小字打开操作记录（v0.5 2.3）。
 */
function IdeaEntry({
  item,
  today,
  settings,
  items,
  scheduleItems,
  drag,
}: EntryProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const { run, busy } = useSubmit();
  const { complete } = useCompleteItem(settings);
  const fold = useFold(item.id);
  // 离线时只能看（v0.2）：点了不进编辑
  const offline = useOffline();

  async function save(text: string) {
    const result = editItem(
      item,
      { title: text },
      { now: new Date(), settings, items },
    );
    // 没改就直接收起来；存不上时输入框留着
    if (result.ok && result.updates.length === 0) {
      setDraft(null);
      return;
    }
    if (await run(result, { retry: () => void save(text) })) setDraft(null);
  }

  const editing = draft !== null;
  return (
    <li
      ref={drag?.ref}
      {...(editing ? {} : drag?.listeners)}
      style={drag?.style}
      className={cn(
        "flex items-start gap-2 p-3",
        !editing && drag?.className,
        drag?.dimmed && "opacity-40",
      )}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        {draft === null ? (
          <>
            {/* 浮在右上角：第一行让开它们，第二行起文字占满宽度（v0.4） */}
            <div className="float-right my-0 ml-1 flex">
              <ItemButtons
                item={item}
                today={today}
                settings={settings}
                items={items}
                scheduleItems={scheduleItems}
                onComplete={() => void complete(item)}
              />
            </div>
            {/* 不用 <button>：按钮自成一块，不会绕着浮动的图标排，第二行起占不满宽度 */}
            <Fold fold={fold} part="title">
              <div
                role={offline ? undefined : "button"}
                tabIndex={offline ? undefined : 0}
                aria-label={offline ? undefined : copy.pools.ideas.edit}
                className={cn(
                  "break-words whitespace-pre-wrap",
                  !offline &&
                    "focus-visible:ring-ring/50 cursor-text rounded-sm outline-none focus-visible:ring-[3px]",
                )}
                onClick={(event) => {
                  // 点里面的网址是打开链接，不进入编辑（v0.5 1.5）
                  if (offline || (event.target as Element).closest("a")) return;
                  setDraft(item.title);
                }}
                onKeyDown={(event) => {
                  if (offline || event.target !== event.currentTarget) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setDraft(item.title);
                  }
                }}
              >
                {/* 分点和编号列表照样显示；清单的方框不能点，要改就点进去改文字（v0.4） */}
                <NoteText text={item.title} />
              </div>
            </Fold>
            {/* 在正文外面：点“展开”不会进入编辑 */}
            <FoldToggle fold={fold} />
            <ProgressBar item={item} />
          </>
        ) : (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save(draft);
            }}
          >
            <Textarea
              autoFocus
              aria-label={copy.pools.titleLabels.idea}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (isSubmitKey(event)) {
                  event.preventDefault();
                  void save(draft);
                }
                if (event.key === "Escape") {
                  // 只收起这一条，不让外层（比如对话框）也收到
                  event.stopPropagation();
                  setDraft(null);
                }
              }}
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDraft(null)}
              >
                {copy.pools.ideas.cancel}
              </Button>
              <Button type="submit" size="sm" disabled={busy}>
                {copy.pools.ideas.save}
              </Button>
            </div>
          </form>
        )}
        <PoolMeta
          item={item}
          today={today}
          settings={settings}
          onOpen={() => setHistory(true)}
        />
      </div>
      {history && (
        <PoolItemActions
          item={item}
          today={today}
          settings={settings}
          items={items}
          start="history"
          onClose={() => setHistory(false)}
        />
      )}
    </li>
  );
}
