import { Search as SearchIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ItemTitle } from "@/components/item-title";
import { ProgressBar } from "@/components/progress-bar";
import { StatusMessage } from "@/components/page";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import { useItemActions, usePoolItems, useSearch } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { isPoolCompletion, uncompleteTask } from "@/domain/schedule";
import {
  searchSections,
  searchTerms,
  type SearchSection,
} from "@/domain/search";
import type { EventAction, Item, Settings } from "@/domain/types";
import { DeleteButton } from "@/features/deletion/DeleteButton";
import { PoolItemCard } from "@/features/pools/PoolItemCard";
import { TaskCard } from "@/features/today/TaskCard";
import { useDebounced } from "@/hooks/useDebounced";
import { useSubmit } from "@/hooks/useSubmit";
import { formatLongDate, formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/** 停止打字多久后才搜（毫秒） */
const SEARCH_DELAY = 250;

interface Props {
  today: DateString;
  settings: Settings;
  /** 日程里的任务（主页取好的）：卡片上挪日期、安排到时数每天的名额 */
  scheduleItems: readonly Item[] | undefined;
  onClose: () => void;
}

/**
 * 全局搜索：边打边搜，搜标题和备注。搜出来的按日程（每天一组）、池子（每池一组）、已处理分组。
 * 日程和池子里的照常是卡片，能就地完成、挪日期、安排到；已处理的只列出来，写着在哪个池子、怎么处理的。
 * 和别的对话框一样，关掉程序再打开时不恢复。
 */
export function SearchDialog({
  today,
  settings,
  scheduleItems,
  onClose,
}: Props) {
  const [text, setText] = useState("");
  const terms = searchTerms(useDebounced(text, SEARCH_DELAY));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="top-[max(1rem,env(safe-area-inset-top))] flex max-h-[calc(var(--viewport-height,100dvh)-2rem-env(safe-area-inset-top))] translate-y-0 flex-col gap-3 p-4 sm:top-[8vh] sm:max-h-[84vh] sm:max-w-xl">
        <DialogTitle className="sr-only">{copy.search.title}</DialogTitle>
        <DialogDescription className="sr-only">
          {copy.search.hint}
        </DialogDescription>
        {/* 右边留出关闭按钮的位置 */}
        <div className="relative mr-8">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
          <Input
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={copy.search.placeholder}
            aria-label={copy.search.title}
            // 浏览器自带的清除按钮会和对话框的关闭按钮挨在一起，两个叉，藏掉
            className="pl-8 [&::-webkit-search-cancel-button]:hidden"
          />
        </div>
        <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4">
          {terms.length === 0 ? (
            <p className="text-muted-foreground px-1 py-2 text-sm">
              {copy.search.hint}
            </p>
          ) : (
            <SearchResults
              terms={terms}
              today={today}
              settings={settings}
              scheduleItems={scheduleItems}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SearchResults({
  terms,
  today,
  settings,
  scheduleItems,
}: {
  terms: readonly string[];
  today: DateString;
  settings: Settings;
  scheduleItems: readonly Item[] | undefined;
}) {
  const query = useSearch(terms);
  // 池子里的条目：卡片上换池时数名额
  const poolItems = usePoolItems().data ?? [];
  // 已放弃的那几条能不能删（误放弃的，v0.3 M53）：一次取它们的操作记录
  const abandoned = (query.data?.items ?? [])
    .filter((item) => item.state === "abandoned" && item.recurring === "")
    .map((item) => item.id);
  const actions = useItemActions(abandoned).data;

  if (query.isPending) return <StatusMessage text={copy.search.searching} />;
  if (!query.data) {
    return (
      <StatusMessage
        text={copy.search.failed}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const { items, total } = query.data;
  if (items.length === 0) return <StatusMessage text={copy.search.empty} />;

  const card = { today, settings };
  return (
    // 换了词、新结果还没回来时，先接着显示上一次的，淡一点
    <div
      className={cn(
        "space-y-4 pb-1 transition-opacity",
        query.isPlaceholderData && "opacity-60",
      )}
    >
      {searchSections(items).map((section) => (
        <section key={sectionKey(section)} className="space-y-2">
          <h3 className="text-muted-foreground px-1 text-xs">
            {sectionHeading(section)}
          </h3>
          <ul className="space-y-2">
            {section.items.map((item) =>
              section.kind === "day" ? (
                <TaskCard
                  key={item.id}
                  item={item}
                  items={scheduleItems ?? []}
                  {...card}
                />
              ) : section.kind === "pool" ? (
                <PoolItemCard
                  key={item.id}
                  item={item}
                  items={poolItems}
                  scheduleItems={scheduleItems}
                  {...card}
                />
              ) : (
                <ClosedResult
                  key={item.id}
                  item={item}
                  today={today}
                  settings={settings}
                  actions={actions?.get(item.id)}
                />
              ),
            )}
          </ul>
        </section>
      ))}
      {total > items.length && (
        <p className="text-muted-foreground px-1 text-xs">
          {copy.search.truncated(items.length, total)}
        </p>
      )}
    </div>
  );
}

function sectionKey(section: SearchSection<Item>): string {
  switch (section.kind) {
    case "day":
      return `day:${section.date}`;
    case "pool":
      return `pool:${section.pool}`;
    case "closed":
      return "closed";
  }
}

function sectionHeading(section: SearchSection<Item>): string {
  switch (section.kind) {
    case "day":
      return formatLongDate(section.date);
    case "pool":
      return copy.pools.names[section.pool];
    case "closed":
      return copy.search.closed;
  }
}

/**
 * 已处理的一条：写着在哪个池子、怎么处理的；有链接的标题照样能点开。
 * 误放弃的（只有新建、放弃两条记录）右下角有“删除”（v0.3 M53），点两次确认。
 * 池子里直接完成的右下角有“取消完成”，回到原来的池子（isPoolCompletion）：它不在任何列表里，
 * 原来只有完成后几秒的提示里能撤销。
 */
function ClosedResult({
  item,
  today,
  settings,
  actions,
}: {
  item: Item;
  today: DateString;
  settings: Settings;
  actions: readonly EventAction[] | undefined;
}) {
  const { run, busy } = useSubmit();
  async function uncomplete() {
    const result = uncompleteTask(item, { now: new Date(), settings });
    if (await run(result, { retry: () => void uncomplete() })) {
      toast.success(copy.search.uncompleted(copy.pools.names[item.pool]));
    }
  }
  return (
    <li className="bg-card text-card-foreground space-y-0.5 rounded-xl border p-3">
      <ItemTitle
        item={item}
        className={cn(
          item.url === "" && "text-muted-foreground",
          item.url === "" && item.state === "done" && "line-through",
        )}
      />
      {item.note && (
        <p className="text-muted-foreground line-clamp-2 text-sm break-words whitespace-pre-wrap">
          {item.note}
        </p>
      )}
      <ProgressBar item={item} />
      <div className="flex items-center gap-2">
        <p className="text-muted-foreground text-xs">
          {[copy.pools.names[item.pool], closedState(item, today)].join(
            copy.task.separator,
          )}
        </p>
        {isPoolCompletion(item) && (
          <Button
            variant="ghost"
            size="sm"
            // 不把这一行撑高：和卡片上的图标按钮一样往上下各借一点
            className="text-muted-foreground -my-1.5 ml-auto h-7"
            disabled={busy}
            onClick={() => void uncomplete()}
          >
            {copy.search.uncomplete}
          </Button>
        )}
        <DeleteButton
          item={item}
          actions={actions}
          size="sm"
          // 不把这一行撑高：和卡片上的图标按钮一样往上下各借一点
          className={cn("-my-1.5 h-7", !isPoolCompletion(item) && "ml-auto")}
        />
      </div>
    </li>
  );
}

function closedState(item: Item, today: DateString): string {
  const { states } = copy.search;
  switch (item.state) {
    case "done":
      return states.done(
        item.done_date && formatShortDate(item.done_date, today),
      );
    case "abandoned":
    case "split":
    case "archived":
      return states[item.state];
    case "scheduled":
    case "pooled":
      // 没处理的在日程和池子的组里，不会走到这里
      return "";
  }
}
