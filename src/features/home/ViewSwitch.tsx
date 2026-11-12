import { copy } from "@/copy";
import { cn } from "@/lib/utils";

const VIEWS = ["schedule", "pools"] as const;
export type View = (typeof VIEWS)[number];

interface Props {
  view: View;
  onChange: (view: View) => void;
}

/** 页面顶部的视图切换：日程、事项池。M20 加上“组合”，并让每台设备记住上次用的。 */
export function ViewSwitch({ view, onChange }: Props) {
  return (
    <div
      role="tablist"
      className="bg-secondary grid grid-cols-2 gap-1 rounded-lg p-1"
    >
      {VIEWS.map((option) => (
        <button
          key={option}
          type="button"
          role="tab"
          aria-selected={option === view}
          onClick={() => onChange(option)}
          className={cn(
            "rounded-md py-1.5 text-sm font-medium transition-colors",
            "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
            option === view
              ? "bg-card text-card-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {copy.views[option]}
        </button>
      ))}
    </div>
  );
}
