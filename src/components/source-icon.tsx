import { Globe } from "lucide-react";
import { useId, useState } from "react";

import { copy } from "@/copy";
import { faviconUrl, sourceOf, type Platform } from "@/domain/links";
import type { Item } from "@/domain/types";
import { cn } from "@/lib/utils";

import { BRAND_ICONS } from "./brand-icons";

/** 和文字一样高，压在第一行的基线上，后面空一点 */
const INLINE = "mr-1.5 inline-block size-[1em] shrink-0 align-[-0.125em]";

/**
 * 标题前的来源图标（v0.3 M25）：自己选了 AI 的用它，没选的按链接现算（domain 的 sourceOf），都没有的不显示。
 * B站、公众号、小红书、抖音、X 和三个 AI 用自带的图标（brand-icons.ts）；认不出来的网页用那个网站自己的 favicon，
 * 不带来源页加载，取不到（没有、不是图片、离线）换成通用的地球图标。
 */
export function SourceIcon({
  item,
  className,
}: {
  item: Pick<Item, "platform" | "url">;
  className?: string;
}) {
  const source = sourceOf(item);
  if (source === null) return null;
  if (source === "web") {
    return <Favicon url={item.url} className={cn(INLINE, className)} />;
  }
  return <BrandIcon source={source} className={cn(INLINE, className)} />;
}

/** 自带的图标，选 AI 的按钮上也用它。 */
export function BrandIcon({
  source,
  className,
}: {
  source: Exclude<Platform, "web">;
  className?: string;
}) {
  const name = copy.links.platforms[source];
  // 同一页上有好几个 Gemini 图标，渐变的 id 不能重复；useId 带的冒号这类字符去掉，url(#…) 里才认
  const id = useId().replace(/[^\w-]/g, "");
  // 小红书的标志是“小红书”三个字，图标那么小认不出来：照它的 App 图标，红底圆角方块上白字
  const badge = source === "xiaohongshu";
  return (
    <svg
      role="img"
      aria-label={name}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      style={{ color: `var(--brand-${source})` }}
    >
      <title>{name}</title>
      {source === "gemini" ? (
        <GeminiColors id={id} />
      ) : badge ? (
        <>
          <rect width="24" height="24" rx="5" />
          <path
            d={BRAND_ICONS[source]}
            style={{ fill: "var(--brand-xiaohongshu-foreground)" }}
            transform="translate(1.5 1.5) scale(0.875)"
          />
        </>
      ) : (
        <path d={BRAND_ICONS[source]} />
      )}
    </svg>
  );
}

/**
 * Gemini 现在的标志是四色渐变的四角星（Simple Icons 只给单色）：星形里铺蓝色，上面的角晕开红色、
 * 左边的角黄色、下面和左下绿色，右边和中间留蓝色。位置和颜色照官方图标量的（颜色在主题变量 --brand-gemini-*）。
 */
function GeminiColors({ id }: { id: string }) {
  const blob = (color: string) => ({ fill: `var(--brand-gemini-${color})` });
  return (
    <>
      <defs>
        <clipPath id={`${id}-star`}>
          <path d={BRAND_ICONS.gemini} />
        </clipPath>
        <filter id={`${id}-blur`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2" />
        </filter>
      </defs>
      <g clipPath={`url(#${id}-star)`}>
        <rect width="24" height="24" style={blob("blue")} />
        <g filter={`url(#${id}-blur)`}>
          <ellipse cx="9" cy="2" rx="6.5" ry="7" style={blob("red")} />
          <ellipse cx="1" cy="11.5" rx="7" ry="5.5" style={blob("yellow")} />
          <ellipse cx="7" cy="21" rx="7" ry="7" style={blob("green")} />
        </g>
      </g>
    </>
  );
}

function Favicon({ url, className }: { url: string; className: string }) {
  const src = faviconUrl(url);
  // 记着哪个网址失败了：链接改了换一个网站，重新试
  const [failed, setFailed] = useState("");
  if (failed === src) {
    return (
      <Globe aria-hidden className={cn(className, "text-muted-foreground")} />
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      draggable={false}
      className={className}
      onError={() => setFailed(src)}
    />
  );
}
