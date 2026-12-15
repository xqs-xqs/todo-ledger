// 登录后各页面共用的外框：页面宽度、顶部标题和退出登录、加载中 / 加载失败。
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";

import { ConnectionStatus } from "@/components/connection-status";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { logout } from "@/data/auth";
import { cn } from "@/lib/utils";

const layouts = {
  /** 和手机一样宽，居中 */
  narrow:
    "mx-auto max-w-md space-y-4 px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]",
  /** 宽屏：占满窗口宽度，内容自己决定多宽（比如今天列表还是居中的一列） */
  wide: "space-y-4 px-6 pt-6 pb-10",
  /** 宽屏的看板：再占满窗口高度，页面本身不滚，看板横着滚、每列自己上下滚 */
  board: "flex h-dvh flex-col gap-4 px-6 pt-6 pb-4",
};

export function Page({
  children,
  layout = "narrow",
}: {
  children: ReactNode;
  layout?: keyof typeof layouts;
}) {
  return <main className={layouts[layout]}>{children}</main>;
}

export function PageHeader({
  embedded,
  nav,
  title,
  subtitle,
  actions,
}: {
  /** 宽屏上视图切换和标题排在同一行，放在最左边；窄屏上切换单独一行，不经过这里 */
  nav?: ReactNode;
  /** 外层已有连接状态和退出入口。 */
  embedded?: boolean;
  /** 一般是一句字；今天列表顶部是能翻、能点开日历的日期（v0.4 2.2） */
  title: ReactNode;
  subtitle?: string;
  /** 放在退出登录左边的按钮 */
  actions?: ReactNode;
}) {
  return (
    <header
      className={cn(
        "flex items-start justify-between",
        nav ? "gap-6" : "gap-2",
      )}
    >
      {nav}
      <div className="min-w-0 flex-1 space-y-0.5">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && (
          <p className="text-muted-foreground text-sm">{subtitle}</p>
        )}
        {!embedded && <ConnectionStatus />}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {actions}
        {!embedded && <LogoutButton />}
      </div>
    </header>
  );
}

export function LogoutButton({ withText = false }: { withText?: boolean }) {
  const queryClient = useQueryClient();
  return (
    <Button
      variant="ghost"
      size={withText ? "sm" : "icon"}
      aria-label={copy.home.logout}
      title={copy.home.logout}
      onClick={() => {
        logout();
        queryClient.clear();
      }}
    >
      <LogOut />
      {withText && copy.home.logout}
    </Button>
  );
}

/** 加载中、加载失败的提示；给了 onRetry 就带一个“重试”按钮。 */
export function StatusMessage({
  text,
  onRetry,
}: {
  text: string;
  onRetry?: () => void;
}) {
  return (
    <div className="text-muted-foreground flex flex-col items-center gap-3 py-16 text-sm">
      <p role="status">{text}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {copy.common.retry}
        </Button>
      )}
    </div>
  );
}
