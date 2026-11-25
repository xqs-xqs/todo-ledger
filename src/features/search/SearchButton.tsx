import { Search as SearchIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import type { DateString } from "@/domain/dates";
import type { Item, Settings } from "@/domain/types";

import { SearchDialog } from "./SearchDialog";

interface Props {
  /** 宽屏上写着“搜索”，窄屏上只有图标 */
  wide: boolean;
  today: DateString;
  settings: Settings;
  scheduleItems: readonly Item[] | undefined;
}

/** 视图切换旁边的搜索入口，点开是搜索对话框。搜索在服务器上做，离线时不能点。 */
export function SearchButton({ wide, ...dialog }: Props) {
  const [open, setOpen] = useState(false);
  const offline = useOffline();
  return (
    <>
      <Button
        variant="outline"
        size={wide ? "default" : "icon"}
        className="text-muted-foreground"
        aria-label={copy.search.button}
        title={copy.search.button}
        disabled={offline}
        onClick={() => setOpen(true)}
      >
        <SearchIcon />
        {wide && copy.search.button}
      </Button>
      {open && <SearchDialog {...dialog} onClose={() => setOpen(false)} />}
    </>
  );
}
