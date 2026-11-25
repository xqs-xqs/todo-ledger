import type PocketBase from "pocketbase";

import type { Recurring } from "../domain/types";

/** 全部周期事项（包括停用的），一般只有十几条。顺序在 domain 里排（countdownList）。 */
export function fetchRecurring(pb: PocketBase): Promise<Recurring[]> {
  return pb.collection("recurring").getFullList<Recurring>({
    fields: "id,name,rule,next_due,remind_days,note,stopped,version",
  });
}
