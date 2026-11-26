import type { Item } from "@/domain/types";
import { cn } from "@/lib/utils";

import { SourceIcon } from "./source-icon";

/**
 * 条目的标题，前面是来源图标（v0.3 M25）。有链接的点了在新窗口打开，网址不明文显示；
 * 没链接的（待看回答常常只写一句、选了是哪个 AI）只是文字。className 两种都加在标题上（已完成的划掉这类）。
 */
export function ItemTitle({
  item,
  className,
}: {
  item: Pick<Item, "title" | "url" | "platform">;
  className?: string;
}) {
  const content = (
    <>
      <SourceIcon item={item} />
      {item.title}
    </>
  );
  if (item.url === "") {
    return <p className={cn("break-words", className)}>{content}</p>;
  }
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noreferrer"
      className={cn("text-primary break-words hover:underline", className)}
    >
      {content}
    </a>
  );
}
