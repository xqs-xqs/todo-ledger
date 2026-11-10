import { Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import {
  MAX_SPLIT_PARTS,
  splitDayLoads,
  type SplitPart,
} from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import { cn } from "@/lib/utils";

import { newSplitPart } from "./splitParts";

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  items: readonly Item[];
  /** 写到一半的行由外面保管：去选标签再返回、提交失败，内容都还在 */
  parts: readonly SplitPart[];
  onChange: (parts: SplitPart[]) => void;
  onNext: () => void;
  busy: boolean;
}

/**
 * 拆分表单：每行一个子任务，各选日期；标题空着的行不算。
 * 日期旁边写那天排进去后一共几条（原任务的名额让出来，前面几行也算上）。
 */
export function SplitForm({
  item,
  today,
  settings,
  items,
  parts,
  onChange,
  onNext,
  busy,
}: Props) {
  const loads = splitDayLoads(item, parts, items);
  const update = (index: number, change: Partial<SplitPart>) =>
    onChange(
      parts.map((part, i) => (i === index ? { ...part, ...change } : part)),
    );

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        onNext();
      }}
    >
      <ul className="space-y-3">
        {parts.map((part, index) => {
          const load = loads[index] ?? null;
          const full = load !== null && load > settings.daily_limit;
          return (
            <li key={part.id} className="space-y-1.5">
              <div className="flex items-center gap-1">
                <Input
                  aria-label={copy.split.partTitle(index + 1)}
                  placeholder={copy.split.partTitle(index + 1)}
                  value={part.title}
                  onChange={(event) =>
                    update(index, { title: event.target.value })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground"
                  aria-label={copy.split.remove}
                  title={copy.split.remove}
                  disabled={parts.length === 1}
                  onClick={() => onChange(parts.filter((_, i) => i !== index))}
                >
                  <X />
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  aria-label={copy.today.date}
                  className="w-auto"
                  min={today}
                  required
                  value={part.date}
                  onChange={(event) =>
                    update(index, { date: event.target.value })
                  }
                />
                {load !== null && (
                  <span
                    className={cn(
                      "text-xs",
                      full ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {full
                      ? copy.split.dayFull
                      : copy.split.dayLoad(load, settings.daily_limit)}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={parts.length >= MAX_SPLIT_PARTS}
          onClick={() =>
            onChange([...parts, newSplitPart(parts.at(-1)?.date ?? today)])
          }
        >
          <Plus />
          {copy.split.add}
        </Button>
        <Button type="submit" disabled={busy}>
          {copy.split.next}
        </Button>
      </div>
    </form>
  );
}
