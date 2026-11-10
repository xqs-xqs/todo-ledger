import { Page, StatusMessage } from "@/components/page";
import { copy } from "@/copy";
import { classifyError } from "@/data/errors";
import { useAuthRefresh, useSettings } from "@/data/queries";
import { TodayPage } from "@/features/today/TodayPage";

/** 登录后的主页。先读设置，日界线和上限都从设置来。 */
export function HomePage() {
  useAuthRefresh();
  const settings = useSettings();

  if (settings.isPending) {
    return (
      <Page>
        <StatusMessage text={copy.common.loading} />
      </Page>
    );
  }
  if (settings.isError) {
    const network = classifyError(settings.error).kind === "network";
    return (
      <Page>
        <StatusMessage
          text={network ? copy.home.loadFailedNetwork : copy.home.loadFailed}
          onRetry={() => void settings.refetch()}
        />
      </Page>
    );
  }
  return <TodayPage settings={settings.data} />;
}
