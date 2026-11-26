import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Props {
  label: string;
  /** 点了一次后按钮上的字：再点才真的做 */
  confirmLabel: string;
  /** 点了一次后按钮下面的说明（删的是什么、留下什么），不给就不写 */
  hint?: string;
  disabled?: boolean;
  size?: "default" | "sm";
  className?: string;
  onConfirm: () => void;
}

/**
 * 点两次才做的按钮（删除用，v0.3 M53）：第一次变红、换成 confirmLabel，再点才做。
 * 失去焦点就回到第一次，免得之后顺手一点就删了。
 */
export function ConfirmButton({
  label,
  confirmLabel,
  hint,
  disabled,
  size = "default",
  className,
  onConfirm,
}: Props) {
  const [confirming, setConfirming] = useState(false);
  const button = (
    <Button
      size={size}
      variant={confirming ? "destructive" : "secondary"}
      className={cn(!confirming && "text-destructive", className)}
      disabled={disabled}
      onBlur={() => setConfirming(false)}
      onClick={() => (confirming ? onConfirm() : setConfirming(true))}
    >
      {confirming ? confirmLabel : label}
    </Button>
  );
  if (!hint) return button;
  return (
    <div className="grid gap-1">
      {button}
      {confirming && <p className="text-destructive text-xs">{hint}</p>}
    </div>
  );
}
