import { copy } from "@/copy";
import { toast } from "sonner";
let last: { undo: () => void; expires: number } | undefined;
export function undoRecent() {
  if (!last || last.expires < Date.now()) return false;
  const { undo } = last;
  last = undefined;
  toast.dismiss("quiet-complete");
  undo();
  return true;
}
export function offerUndo(undo: () => void, label: string) {
  last = { undo, expires: Date.now() + 30000 };
  toast(label, {
    id: "quiet-complete",
    duration: 4200,
    action: {
      label: copy.review.undo,
      onClick: () => {
        undoRecent();
      },
    },
  });
}
export function clearUndo() {
  last = undefined;
  toast.dismiss("quiet-complete");
}
