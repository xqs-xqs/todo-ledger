// 几个选项里选一个的分段按钮：顶部的视图切换用它。
import { cn } from "@/lib/utils";

interface Props<T extends string> {
  options: readonly T[];
  value: T;
  labels: Record<T, string>;
  onChange: (value: T) => void;
  className?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  labels,
  onChange,
  className,
}: Props<T>) {
  return (
    <div
      role="tablist"
      className={cn("bg-secondary flex gap-1 rounded-lg p-1", className)}
    >
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="tab"
          aria-selected={option === value}
          onClick={() => onChange(option)}
          className={cn(
            "flex-1 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
            "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
            option === value
              ? "bg-card text-card-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {labels[option]}
        </button>
      ))}
    </div>
  );
}
