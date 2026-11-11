import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copy } from "@/copy";
import { countInPool, poolShortfall, type Eviction } from "@/domain/pools";
import type { Item, NewTag, Pool, Settings } from "@/domain/types";

import { EvictPicker } from "./EvictPicker";

interface Props {
  pool: Pool;
  items: readonly Item[];
  settings: Settings;
  busy: boolean;
  onEvict: (evict: Eviction, tags: NewTag[]) => Promise<void>;
  onClose: () => void;
}

/** 往满了的池子里加东西时弹出来：先腾出一条（超出上限的要腾几条），新的才能进来。 */
export function PoolFullDialog({
  pool,
  items,
  settings,
  onClose,
  ...picker
}: Props) {
  const limit = settings.pool_limits[pool];
  const needed = poolShortfall(items, pool, limit);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6">
            {copy.pools.full.title(
              copy.pools.names[pool],
              countInPool(items, pool),
              limit,
            )}
          </DialogTitle>
          <DialogDescription>
            {needed > 1 ? copy.pools.full.over(needed) : copy.pools.full.hint}
          </DialogDescription>
        </DialogHeader>
        <EvictPicker
          pool={pool}
          items={items}
          settings={settings}
          {...picker}
        />
      </DialogContent>
    </Dialog>
  );
}
