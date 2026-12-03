import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import { parseShare, type PastedLink } from "@/domain/links";

interface Props {
  value: string;
  onChange: (url: string) => void;
  /** 粘进来的是整段分享文字：框里只留链接，能预填的交给外面（还空着的描述才填） */
  onShare?: (link: PastedLink) => void;
  /** 能粘分享文字（POOL_FIELDS 的 share：v0.5 起除待看回答外都能）；待看回答是普通的链接框 */
  share: boolean;
  /**
   * 框里的提示字。不给的话能粘分享文字的写“粘贴分享文字或链接”（待看视频、待看文章，主要就是贴链接），
   * 别的写“链接（可选）”
   */
  label?: string;
}

/**
 * 链接框。不用 type="url"：浏览器会拦下没写 https:// 的网址，domain 会自己补上。
 * 能粘分享文字的（v0.3 M25）：带空白的文字里截得出链接，就换成那个链接，下面写认出来的平台。
 * 只有一个网址的照原样留着，免得边打字边被改写。
 */
export function LinkField({
  value,
  onChange,
  onShare,
  share,
  label = share ? copy.pools.shareUrl : copy.pools.url,
}: Props) {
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
