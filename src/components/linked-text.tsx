// 文字里的 http(s) 网址显示成能点的链接（v0.5 1.5）：备注、灵感。认法在 src/domain/links.ts 的 splitUrls。
import { shortUrl, splitUrls } from "@/domain/links";

/**
 * 网址截短显示（shortUrl），鼠标停上去看得到全文；在新窗口打开，Windows 外壳里交给系统浏览器（src/lib/desktop.ts）。
 * 存的仍是原文：搜索照样搜得到网址，编辑时看到的是写的样子。
 * 链接是卡片里“本来就有用处的地方”，点它不打开编辑（src/lib/cardOpen.ts），灵感里点它也不进入编辑。
 */
export function LinkedText({ text }: { text: string }) {
  return splitUrls(text).map((piece, index) =>
    piece.kind === "text" ? (
      piece.text
    ) : (
      <a
        key={index}
        href={piece.url}
        target="_blank"
        rel="noreferrer"
        title={piece.text}
        className="text-primary break-all hover:underline"
      >
        {shortUrl(piece.text)}
      </a>
    ),
  );
}
