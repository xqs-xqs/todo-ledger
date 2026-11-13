import { Segmented } from "@/components/segmented";
import { copy } from "@/copy";

import { NARROW_VIEWS, VIEWS, type View } from "./views";

interface Props {
  view: View;
  wide: boolean;
  onChange: (view: View) => void;
  className?: string;
}

/** 页面顶部的视图切换：日程、事项池，宽屏上还有组合。上次用的哪种由主页按设备记住。 */
export function ViewSwitch({ view, wide, onChange, className }: Props) {
  return (
    <Segmented
      options={wide ? VIEWS : NARROW_VIEWS}
      value={view}
      labels={copy.views}
      onChange={onChange}
      className={className}
    />
  );
}
