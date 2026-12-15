import { copy } from "@/copy";
import { Info } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export function Hint({ label, text }: { label: string; text: string }) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={copy.report.help(label)}
        title={copy.report.helpTitle}
        className="report-info"
      >
        <Info />
      </PopoverTrigger>
      <PopoverContent
        className="report-help"
        side="top"
        align="center"
        collisionPadding={12}
        sideOffset={5}
      >
        {text}
      </PopoverContent>
    </Popover>
  );
}
