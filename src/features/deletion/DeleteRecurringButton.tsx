import { copy } from "@/copy";
import type { Recurring } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";

import { ConfirmButton } from "./ConfirmButton";

interface Props {
  recurring: Recurring;
  /** 点了一次后下面写的说明：周期事项页和日程里那一期的卡片上说法不同 */
  hint: string;
  onDeleted?: () => void;
}

/**
 * 整条删除周期事项（v0.3 M54），点两次确认，确认时写明删的是整条：
 * 日程里没动过的那一期一起删，以前的几期留着、不再算是它的（服务器在一个事务里做，pb_hooks/deletion.js）。
 */
export function DeleteRecurringButton({ recurring, hint, onDeleted }: Props) {
  const { removeRecurring, busy } = useSubmit();

  async function confirm() {
    if (await removeRecurring(recurring)) onDeleted?.();
  }

  return (
    <ConfirmButton
      label={copy.deletion.recurring.delete}
      confirmLabel={copy.deletion.confirm}
      hint={hint}
      disabled={busy}
      onConfirm={() => void confirm()}
    />
  );
}
