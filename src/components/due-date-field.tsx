import { X } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import { cn } from "@/lib/utils";

interface Props {
  /** 空的是不设 */
  value: DateString;
  onChange: (value: DateString) => void;
  /** 能选的最早一天（今天）；编辑时已经过了截止的，原来的日子照样显示 */
  min: DateString;
  /** 改不了（周期事项的那一期：截止日期就是到期日） */
  disabled?: boolean;
  className?: string;
}

/**
 * 截止日期的输入框（v0.3）：“截止 [日期]”，可以不设。设了以后旁边有一个叉，点了清掉。
 * 新建日程任务、往池子里加、编辑都用它。
 */
export function DueDateField({
  value,
  onChange,
  min,
  disabled = false,
  className,
}: Props) {
  const id = useId();
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <label className="text-muted-foreground shrink-0 text-sm" htmlFor={id}>
        {copy.due.label}
      </label>
      <Input
        id={id}
        type="date"
        aria-label={copy.due.field}
        className="w-auto"
        min={value !== "" && value < min ? value : min}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value !== "" && !disabled && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground size-8"
          aria-label={copy.due.clear}
          title={copy.due.clear}
          onClick={() => onChange("")}
        >
          <X />
        </Button>
      )}
    </div>
  );
}
