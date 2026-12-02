import { X } from "lucide-react";
import { useId } from "react";

import { DatePicker } from "@/components/date-picker";
import { Button } from "@/components/ui/button";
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
 * 截止日期的输入框（v0.3）：“截止 [日期]”，可以不设（写“不设截止”）。设了以后旁边有一个叉，点了清掉。
 * v0.4 起日期用统一的日历（DatePicker）。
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
      <DatePicker
        id={id}
        aria-label={copy.due.field}
        today={min}
        min={value !== "" && value < min ? value : min}
        placeholder={copy.due.none}
        disabled={disabled}
        value={value}
        onChange={onChange}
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
