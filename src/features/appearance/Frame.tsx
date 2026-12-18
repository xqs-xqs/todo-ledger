import { useEffect, useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { copy } from "@/copy";
import { todayList } from "@/domain/today";
import type { Item, Settings } from "@/domain/types";
import { SearchDialog } from "@/features/search/SearchDialog";
import { NewTaskForm } from "@/features/today/NewTaskForm";
import { useOffline } from "@/data/offline";
import { ConnectionStatus } from "@/components/connection-status";
import type { Screen } from "@/features/home/views";
import { QuietHeader } from "./QuietHeader";
import { clearUndo, undoRecent } from "./recent";
import { ComposerContext } from "./composer";
import "./styles.css";

interface Props {
  targetDate: string;
  page: Screen;
  go: (p: Screen) => void;
  children: ReactNode;
  today: string;
  settings: Settings;
  items: readonly Item[] | undefined;
  wide: boolean;
}
export function Frame({
  page,
  go,
  children,
  today,
  items,
  settings,
  wide,
  targetDate,
}: Props) {
  const { pending } = todayList(items ?? [], today);
  const [search, setSearch] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const offline = useOffline();
  useEffect(() => {
    if (offline) clearUndo();
    return clearUndo;
  }, [offline]);
  const isBoard = page === "combo" || page === "pools" || page === "week";
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey) return;
      if (
        e.target instanceof HTMLElement &&
        e.target.closest("input,textarea,select,[contenteditable]")
      )
        return;
      if (
        document.querySelector('[role="dialog"], [data-slot="popover-content"]')
      )
        return;
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "z" &&
        !offline &&
        undoRecent()
      ) {
        e.preventDefault();
        return;
      }
      if (
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") ||
        e.key === "/"
      ) {
        e.preventDefault();
        if (!offline) setSearch(true);
      }
      if (
        items &&
        page !== "weekly" &&
        !e.metaKey &&
        !e.ctrlKey &&
        e.key.toLowerCase() === "n"
      ) {
        e.preventDefault();
        if (isBoard) {
          const lane =
            document.activeElement?.closest("[data-section]") ??
            document.querySelector(
              page === "pools"
                ? ".workspace [data-section]"
                : '.workspace [data-kind="day"]',
            );
          lane?.querySelector<HTMLButtonElement>("[data-group-add]")?.click();
          return;
        }
        const inline = document.querySelector<HTMLButtonElement>(
          ".q-day .add-line, .q-day [data-quick-add]",
        );
        if (inline) inline.click();
        else if (document.querySelector(".q-day [data-writing]"))
          document.querySelector<HTMLElement>(".q-day [data-writing]")?.focus();
        else if (targetDate >= today) setDraft(targetDate);
      }
    }
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [targetDate, today, isBoard, page, offline, items]);
  return (
    <div
      className={"workspace is-quiet" + (wide && isBoard ? " has-board" : "")}
      data-page={page}
      data-phone={!wide || undefined}
    >
      <QuietHeader
        page={page}
        wide={wide}
        go={go}
        search={() => setSearch(true)}
      />
      <div className="q-connection">
        <ConnectionStatus />
      </div>
      <ComposerContext.Provider value={setDraft}>
        <div className="stage" key={page}>
          {children}
        </div>
      </ComposerContext.Provider>
      {search && (
        <SearchDialog
          today={today}
          settings={settings}
          scheduleItems={items}
          onClose={() => setSearch(false)}
        />
      )}
      {draft && items && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDraft(null);
          }}
        >
          <DialogContent className="add-dialog">
            <DialogTitle>{copy.composer.add}</DialogTitle>
            <DialogDescription className="sr-only">
              {copy.today.quota(pending.length, settings.daily_limit)}
            </DialogDescription>
            <NewTaskForm
              settings={settings}
              today={today}
              items={items}
              onAdded={() => setDraft(null)}
              initialDate={draft}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
