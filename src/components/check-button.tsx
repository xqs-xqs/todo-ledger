// 卡片左边的圆形勾选框：日程任务和池子里的条目共用。
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

interface Props {
  checked: boolean;
  /** 读屏文字：没勾时是“完成”，勾了是“取消完成” */
  label: string;
  disabled?: boolean;
  onClick: () => void;
}

export function CheckButton({ checked, label, disabled, onClick }: Props) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors disabled:opacity-50",
        "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
        checked
          ? "border-primary bg-primary text-primary-foreground"
          : "border-muted-foreground/50 hover:border-primary",
      )}
    >
      {checked && <Check className="size-3.5" strokeWidth={3} />}
    </button>
  );
}
