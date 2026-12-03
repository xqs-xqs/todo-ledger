// 备注按格式显示（v0.4 1.4）：分点列表、编号列表、勾选清单，别的照原样。认法在 src/domain/note.ts。
// 里面写的 http(s) 网址能点（v0.5 1.5，LinkedText）。
import { Check } from "lucide-react";

import { copy } from "@/copy";
import { LinkedText } from "@/components/linked-text";
import { parseNote } from "@/domain/note";
import { cn } from "@/lib/utils";

interface Props {
  text: string;
  /**
   * 点清单的勾选框：给了才能点（日程卡片、池子卡片）。没给的显示成不能点的方框：
   * 灵感点一下正文是编辑，能点的勾选框会和它打架；已完成的任务、离线时也不能点
   */
  onToggle?: (line: number) => void;
  /** 正在提交上一次勾选：方框还能看见，先不能点 */
  disabled?: boolean;
  className?: string;
}

/** 行之间不加额外的间距：每行一样高，折叠（1.2）按行高算才准。 */
export function NoteText({ text, onToggle, disabled, className }: Props) {
  return (
    <div className={cn("break-words", className)}>
      {parseNote(text).map((block) => {
        const key =
          block.kind === "text" ? block.lines[0]?.line : block.items[0]?.line;
        switch (block.kind) {
          case "text":
            return (
              <p key={key} className="whitespace-pre-wrap">
                <LinkedText
                  text={block.lines.map((line) => line.text).join("\n")}
                />
              </p>
            );
          case "bullet":
            return (
              <ul key={key} className="list-disc pl-5">
                {block.items.map((item) => (
                  <li key={item.line} className="whitespace-pre-wrap">
                    <LinkedText text={item.text} />
                  </li>
                ))}
              </ul>
            );
          case "ordered":
            return (
              <ol key={key} className="list-decimal pl-5">
                {block.items.map((item) => (
                  <li
                    key={item.line}
                    value={item.number}
                    className="whitespace-pre-wrap"
                  >
                    <LinkedText text={item.text} />
                  </li>
                ))}
              </ol>
            );
          case "check":
            return (
              <ul key={key}>
                {block.items.map((item) => (
                  <li key={item.line} className="flex items-start gap-1.5">
                    <CheckBox
                      checked={item.checked}
                      label={item.text}
                      disabled={disabled}
                      onClick={onToggle && (() => onToggle(item.line))}
                    />
                    <span
                      className={cn(
                        "min-w-0 whitespace-pre-wrap",
                        item.checked && "line-through opacity-60",
                      )}
                    >
                      <LinkedText text={item.text} />
                    </span>
                  </li>
                ))}
              </ul>
            );
        }
      })}
    </div>
  );
}

const BOX =
  "mt-[0.2lh] flex size-[0.6lh] shrink-0 items-center justify-center rounded-[3px] border";

/** 清单的方框。没有 onClick 的只是个样子，读屏跳过（勾没勾看后面的文字划没划掉）。 */
function CheckBox({
  checked,
  label,
  disabled,
  onClick,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const look = checked
    ? "border-primary bg-primary text-primary-foreground"
    : "border-muted-foreground/60";
  const mark = checked && <Check className="size-full" strokeWidth={3} />;
  if (!onClick) {
    return (
      <span aria-hidden className={cn(BOX, look, "opacity-70")}>
        {mark}
      </span>
    );
  }
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={copy.note.check(label)}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        BOX,
        look,
        "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px] disabled:opacity-50",
        // 方框只有十几像素，手指不好点：点的范围往外扩一圈
        "relative after:absolute after:-inset-2 after:content-['']",
        !checked && "hover:border-primary",
      )}
    >
      {mark}
    </button>
  );
}
