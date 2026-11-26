import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import { parseShare, type PastedLink } from "@/domain/links";

interface Props {
  value: string;
  onChange: (url: string) => void;
  /** 粘进来的是整段分享文字：框里只留链接，能预填的交给外面（还空着的描述才填） */
  onShare?: (link: PastedLink) => void;
  /** 能粘分享文字（待看视频、待看文章，POOL_FIELDS 的 share）；别的池子是普通的链接框 */
  share: boolean;
}

/**
 * 链接框。不用 type="url"：浏览器会拦下没写 https:// 的网址，domain 会自己补上。
 * 能粘分享文字的（v0.3 M25）：带空白的文字里截得出链接，就换成那个链接，下面写认出来的平台。
 * 只有一个网址的照原样留着，免得边打字边被改写。
 */
export function LinkField({ value, onChange, onShare, share }: Props) {
  const label = share ? copy.pools.shareUrl : copy.pools.url;
  const platform = share ? parseShare(value)?.platform : undefined;

  function change(text: string) {
    const link = share && /\s/.test(text.trim()) ? parseShare(text) : null;
    if (!link) {
      onChange(text);
      return;
    }
    onChange(link.url);
    onShare?.(link);
  }

  return (
    <div className="space-y-1">
      <Input
        inputMode="url"
        autoCapitalize="off"
        autoCorrect="off"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => change(event.target.value)}
      />
      {platform && (
        <p className="text-muted-foreground px-1 text-xs" aria-live="polite">
          {copy.links.detected(copy.links.platforms[platform])}
        </p>
      )}
    </div>
  );
}
