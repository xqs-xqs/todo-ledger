import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { copy } from "@/copy";
import { POOL_FIELDS } from "@/domain/pools";
import { POOLS, type Pool } from "@/domain/types";
import { cn } from "@/lib/utils";

export interface EditValues {
  title: string;
  note: string;
  url: string;
  pool: Pool;
}

interface Props {
  /** 改到一半的内容由外面保管：去腾名额再返回、提交失败，内容都还在 */
  values: EditValues;
  onChange: (values: EditValues) => void;
  onSave: () => void;
  busy: boolean;
}

/**
 * 编辑池子里的一条：标题、备注或链接（看池子），所属池子。
 * 新池子没有的字段，里面有内容就照样显示，不让内容藏起来。
 * 灵感和本来就有换行的标题用多行输入，单行输入框会把换行吞掉。
 */
export function EditItemForm({ values, onChange, onSave, busy }: Props) {
  const fields = POOL_FIELDS[values.pool];
  const showNote = fields.note || values.note !== "";
  const showUrl = fields.url || values.url !== "";
  const multiline = values.pool === "idea" || values.title.includes("\n");
  const set = (change: Partial<EditValues>) =>
    onChange({ ...values, ...change });
  const titleProps = {
    "aria-label": copy.pools.titleLabels[values.pool],
    placeholder: copy.pools.titleLabels[values.pool],
    value: values.title,
  };

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      {multiline ? (
        <Textarea
          {...titleProps}
          onChange={(event) => set({ title: event.target.value })}
        />
      ) : (
        <Input
          {...titleProps}
          onChange={(event) => set({ title: event.target.value })}
        />
      )}
      {showNote && (
        <Textarea
          aria-label={copy.pools.noteLabels[values.pool]}
          placeholder={copy.pools.noteLabels[values.pool]}
          value={values.note}
          onChange={(event) => set({ note: event.target.value })}
        />
      )}
      {showUrl && (
        <Input
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          aria-label={copy.pools.url}
          placeholder={copy.pools.url}
          value={values.url}
          onChange={(event) => set({ url: event.target.value })}
        />
      )}
      <div className="flex items-center gap-2">
        <label
          className="text-muted-foreground shrink-0 text-sm"
          htmlFor="edit-pool"
        >
          {copy.pools.pool}
        </label>
        <select
          id="edit-pool"
          value={values.pool}
          onChange={(event) => set({ pool: event.target.value as Pool })}
          className={cn(
            "border-input h-9 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-base shadow-xs outline-none md:text-sm",
            "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] dark:bg-input/30",
          )}
        >
          {POOLS.map((pool) => (
            <option key={pool} value={pool}>
              {copy.pools.names[pool]}
            </option>
          ))}
        </select>
        <Button type="submit" disabled={busy}>
          {copy.pools.save}
        </Button>
      </div>
    </form>
  );
}
