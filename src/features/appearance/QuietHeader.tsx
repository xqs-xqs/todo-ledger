import { useState } from "react";
import {
  CalendarDays,
  CalendarRange,
  ChartNoAxesColumn,
  Check,
  ChevronRight,
  Columns2,
  Layers,
  Search,
  Settings2,
  PanelLeft,
} from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { LogoutButton } from "@/components/page";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import type { Screen } from "@/features/home/views";

const pages = {
  ...copy.views,
  ...copy.scheduleModes,
  weekly: copy.weekly.title,
};
const sections = [
  ["today", CalendarDays],
  ["week", CalendarRange],
  ["pools", Layers],
  ["combo", Columns2],
  ["weekly", ChartNoAxesColumn],
] as const;
interface Props {
  wide: boolean;
  page: Screen;
  go: (page: Screen) => void;
  search: () => void;
}
export function QuietHeader({ wide, page, go, search }: Props) {
  const offline = useOffline();
  const [open, setOpen] = useState(false);
  const navigate = (screen: Screen) => {
    setOpen(false);
    go(screen);
  };
  const globalTabs = wide && page !== "today";
  return (
    <header className="q-header">
      <div className="q-start">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            title={copy.navigation.open}
            aria-label={copy.navigation.open}
            className="q-icon open-nav"
          >
            {wide ? (
              <PanelLeft />
            ) : (
              <svg
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                fill="none"
                aria-hidden
              >
                <path d="M3 6h18M3 12h18M3 18h12" />
              </svg>
            )}
          </PopoverTrigger>
          <PopoverContent className="nav-sheet" align="start" sideOffset={6}>
            <nav aria-label={copy.navigation.title}>
              {sections.map(([name, Icon]) => (
                <button
                  key={name}
                  className="nav-item"
                  aria-current={page === name ? "page" : undefined}
                  onClick={() => navigate(name)}
                >
                  <Icon />
                  {pages[name]}
                  {page === name && <Check />}
                </button>
              ))}
            </nav>
            <div className="q-utils">
              <button
                onClick={() => navigate("settings")}
                className="settings-button"
              >
                <Settings2 />
                {copy.settings.open}
                <ChevronRight />
              </button>
              <LogoutButton withText />
            </div>
          </PopoverContent>
        </Popover>
        {(page === "week" || page === "pools" || page === "combo") && !wide && (
          <button className="q-back" onClick={() => navigate("today")}>
            {copy.scheduleModes.today}
          </button>
        )}
        {wide && (
          <button
            className="q-icon search-button"
            aria-label={copy.search.button}
            disabled={offline}
            title={copy.navigation.searchKey}
            onClick={search}
          >
            <Search />
          </button>
        )}
      </div>
      {globalTabs && (
        <nav className="q-direct" aria-label={copy.navigation.title}>
          {sections.map(([name]) => (
            <button
              key={name}
              className="nav-item"
              aria-current={page === name ? "page" : undefined}
              onClick={() => navigate(name)}
            >
              {pages[name]}
            </button>
          ))}
        </nav>
      )}
      <div className="q-end">
        {!wide && (
          <button
            className="q-icon search-button"
            aria-label={copy.search.button}
            disabled={offline}
            onClick={search}
          >
            <Search />
          </button>
        )}
        <button
          className="q-icon"
          aria-label={copy.settings.open}
          title={copy.settings.open}
          onClick={() => navigate("settings")}
        >
          <Settings2 />
        </button>
      </div>
    </header>
  );
}
