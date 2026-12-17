// shadcn/ui 的 Toaster（sonner），按官方源码手抄。
// 官方版用 next-themes 取主题；这里用这台设备的日夜模式（跟随系统，或在设置页手动定的）。
import type { CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

import { useAppearance, useTheme } from "@/hooks/useTheme";

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme={useTheme()}
      position={useAppearance() === "original" ? "top-center" : "bottom-right"}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
