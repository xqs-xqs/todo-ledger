import { BrandIcon } from "@/components/source-icon";
import { copy } from "@/copy";
import { AI_SOURCES, type AiSource } from "@/domain/links";
import { cn } from "@/lib/utils";

interface Props {
  value: AiSource | "";
  onChange: (value: AiSource | "") => void;
}

/**
 * 待看回答选是哪个 AI 的回答（v0.3 M25）：一排按钮，“不选”加三个 AI 的图标，再点一次选中的就是不选。
 * 选了的图标显示在标题前，优先于按链接认出来的。
 */
export function SourcePicker({ value, onChange }: Props) {
  const { source } = copy.links;
  const options: (AiSource | "")[] = ["", ...AI_SOURCES];
  return (
    <div className="space-y-1">
      <p className="text-muted-foreground px-1 text-xs">{source.label}</p>
      <div
        role="radiogroup"
        aria-label={source.label}
        className="flex flex-wrap items-center gap-1"
      >
        {options.map((option) => {
          const selected = option === value;
          return (
            <button
              key={option || "none"}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(selected ? "" : option)}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-md border px-2 text-xs transition-colors",
                "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
                selected
                  ? "border-primary bg-card text-card-foreground"
                  : "text-muted-foreground hover:text-foreground border-transparent",
              )}
            >
              {option === "" ? (
                source.none
              ) : (
                <>
                  <BrandIcon source={option} className="size-4" />
                  {copy.links.platforms[option]}
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
