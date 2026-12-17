import {
  CalendarCheck2,
  CalendarRange,
  ChartNoAxesColumn,
  Columns2,
  Layers,
  Search,
  Settings2,
} from "lucide-react";

import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import type { Screen } from "@/features/home/views";

const sections = [
  ["today", copy.scheduleModes.today, CalendarCheck2],
  ["week", copy.scheduleModes.week, CalendarRange],
  ["pools", copy.views.pools, Layers],
  ["combo", copy.views.combo, Columns2],
  ["weekly", copy.weekly.title, ChartNoAxesColumn],
] as const;

interface Props {
  wide: boolean;
  page: Screen;
  go: (page: Screen) => void;
  search: () => void;
}

export function QuietHeader({ wide, page, go, search }: Props) {
  const offline = useOffline();
  const nav = (
    <nav
      className={wide ? "q-direct" : "phone-tabs"}
      aria-label={copy.navigation.title}
    >
      {sections.map(([name, label, Icon]) => {
        if (!wide && name === "combo") return null;
        return (
          <button
            key={name}
            type="button"
            className={wide ? "nav-item" : undefined}
            aria-current={page === name ? "page" : undefined}
            onClick={() => {
              if (page === name)
                window.scrollTo({ top: 0, behavior: "instant" });
              go(name);
            }}
          >
            {!wide && <Icon aria-hidden />}
            {label}
          </button>
        );
      })}
    </nav>
  );
  return (
    <>
      <header className="q-header">
        <div className="q-start">
          <button
            className="q-icon search-button"
            aria-label={copy.search.button}
            disabled={offline}
            title={copy.navigation.searchKey}
            onClick={search}
          >
            <Search />
            <span>{copy.search.button}</span>
          </button>
        </div>
        {wide && nav}
        <div className="q-end">
          <button
            className="q-icon"
            aria-label={copy.settings.open}
            title={copy.settings.open}
            onClick={() => go("settings")}
          >
            <Settings2 />
          </button>
        </div>
      </header>
      {!wide && nav}
    </>
  );
}
