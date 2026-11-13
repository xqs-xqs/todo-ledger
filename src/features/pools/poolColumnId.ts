import type { Pool } from "@/domain/types";

/** 看板里每个池子那一列的页面 id：缩略图点了用它滚过去 */
export const poolColumnId = (pool: Pool) => `pool-column-${pool}`;
