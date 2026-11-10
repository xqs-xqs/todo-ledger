import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { logout } from "@/data/auth";
import { classifyError } from "@/data/errors";
import { useAuthRefresh, useSettings } from "@/data/queries";
import { useLogicalToday } from "@/hooks/useLogicalToday";
import { formatLongDate } from "@/lib/format";
import type { Settings } from "@/domain/types";

/** 登录后的主页。先读设置，日界线和上限都从设置来。 */
export function HomePage() {
  useAuthRefresh();
  const settings = useSettings();

  if (settings.isPending) return <Status text={copy.common.loading} />;
  if (settings.isError) {
    const network = classifyError(settings.error).kind === "network";
    return (
      <Status
        text={network ? copy.home.loadFailedNetwork : copy.home.loadFailed}
        onRetry={() => void settings.refetch()}
      />
    );
  }
  return <Today settings={settings.data} />;
}

function Today({ settings }: { settings: Settings }) {
  const today = useLogicalToday(settings.day_boundary);
  return (
    <Page>
      <Header title={formatLongDate(today)} />
    </Page>
  );
}

function Page({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      {children}
    </main>
  );
}

function Header({ title }: { title: string }) {
  const queryClient = useQueryClient();
  return (
    <header className="flex items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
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
    </header>
  );
}

function Status({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <Page>
      <div className="text-muted-foreground flex flex-col items-center gap-3 py-20 text-sm">
        <p role="status">{text}</p>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            {copy.common.retry}
          </Button>
        )}
      </div>
    </Page>
  );
}
