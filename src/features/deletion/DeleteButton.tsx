import { useState } from "react";

import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { canDelete } from "@/domain/deletion";
import type { EventAction, Item } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";
import { cn } from "@/lib/utils";

interface Props {
  item: Item;
  /** 这一条全部操作记录的动作；还没取到是 undefined，这时不显示 */
  actions: readonly EventAction[] | undefined;
  /** 删掉了：关掉对话框之类 */
  onDeleted?: () => void;
  size?: "default" | "sm";
  className?: string;
}

/**
 * 删除建错的条目（v0.3 M53）：能删的（domain/deletion.ts，只有一条新建记录、误放弃的）才显示。
 * 点两次确认：第一次变成“再点一次删除”，再点才删。删了找不回来（服务器的备份里还有）。
 */
export function DeleteButton({
  item,
  actions,
  onDeleted,
  size = "default",
  className,
}: Props) {
  const [confirming, setConfirming] = useState(false);
  const { remove, busy } = useSubmit();
  if (!actions || !canDelete(item, actions)) return null;

  async function confirm() {
    if (await remove(item.id)) onDeleted?.();
  }

  return (
    <Button
      size={size}
      variant={confirming ? "destructive" : "secondary"}
      className={cn(!confirming && "text-destructive", className)}
      disabled={busy}
      // 移开焦点（点了别处、按 Tab 走开）就回到第一次，免得之后顺手一点就删了
      onBlur={() => setConfirming(false)}
      onClick={() => (confirming ? void confirm() : setConfirming(true))}
    >
      {confirming ? copy.deletion.confirm : copy.deletion.delete}
    </Button>
  );
}
