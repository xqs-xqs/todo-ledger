// shadcn/ui 的 Textarea（new-york，Tailwind 4），按官方源码手抄。
// 手机上字号是 text-base（16px），iPhone 聚焦时不会自动放大页面；高度随内容长（field-sizing）。
// 浏览器不认 field-sizing 时（较旧的 Safari），每次内容变了用脚本把高度撑到内容那么高。
import { useLayoutEffect, useRef, type ComponentProps } from "react";

import { cn } from "@/lib/utils";

const SIZED_BY_CSS =
  typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");

function Textarea({ className, ref, ...props }: ComponentProps<"textarea">) {
  const own = useRef<HTMLTextAreaElement | null>(null);
  // 只有受控的输入框（传 value）会走这里，项目里的都是
  useLayoutEffect(() => {
    const node = own.current;
    if (SIZED_BY_CSS || !node) return;
    node.style.height = "auto";
    // scrollHeight 不含边框，加回去
    node.style.height = `${node.scrollHeight + node.offsetHeight - node.clientHeight}px`;
  }, [props.value]);

  return (
    <textarea
      ref={(node) => {
        own.current = node;
        if (typeof ref === "function") return ref(node);
        if (ref) ref.current = node;
      }}
      data-slot="textarea"
      className={cn(
        "border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 flex field-sizing-content min-h-16 w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
