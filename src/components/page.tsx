// 登录后各页面共用的外框：页面宽度、顶部标题和退出登录、加载中 / 加载失败。
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { logout } from "@/data/auth";

export function Page({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      {children}
    </main>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  /** 放在退出登录左边的按钮 */
  actions?: ReactNode;
}) {
  const queryClient = useQueryClient();
  return (
    <header className="flex items-start justify-between gap-2">
      <div className="space-y-0.5">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && (
          <p className="text-muted-foreground text-sm">{subtitle}</p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {actions}
        <Button
          variant="ghost"
          size="icon"
          aria-label={copy.home.logout}
          title={copy.home.logout}
          onClick={() => {
            logout();
            queryClient.clear();
          }}
        >
          <LogOut />
        </Button>
      </div>
    </header>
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
