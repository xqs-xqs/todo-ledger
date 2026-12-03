// 链接和来源图标（v0.3 M24）：从整段分享文字里截出链接、认平台、预填描述；标题前的来源图标是哪一个。
// 链接框能粘整段分享文字（POOL_FIELDS 的 share，v0.5 起除待看回答外都能）；待看回答的链接手填，来源（哪个 AI）自己选（source）。
// 备注和灵感里写的网址也在这里认（v0.5 1.5），和截分享文字是同一套规则。
// 不抓网页：标题自己写，图标按链接现算（见 docs/milestones-archive.md 的路线变更记录 2026-11-26）。

/**
 * 链接：去掉首尾空白，没写 http(s):// 的补上 https://。空的返回空字符串，不像网址的返回 null。
 * 存的是规范化后的写法（中文会被转码），反正网址不明文显示。
 */
export function normalizeUrl(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === "") return "";
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  const web = url.protocol === "http:" || url.protocol === "https:";
  return web && url.hostname.includes(".") ? url.href : null;
}

/** 待看回答能自己选的来源：回答是哪个 AI 给的。 */
export const AI_SOURCES = ["chatgpt", "claude", "gemini"] as const;

export type AiSource = (typeof AI_SOURCES)[number];

export function isAiSource(value: unknown): value is AiSource {
  return AI_SOURCES.some((source) => source === value);
}

/**
 * 来源的英文标识，和 items.platform 的枚举一致（pb_migrations/1794312000_create_collections.js，
 * AI 的三个是 1794312011 加的）。web 是认不出来的网页，图标用那个网站自己的。
 */
export type Platform =
  "bilibili" | "wechat" | "xiaohongshu" | "douyin" | "x" | "web" | AiSource;

/** 按域名认得出的来源：本身或者它的子域名都算。没认出来的是 web。 */
const PLATFORM_HOSTS: Record<Exclude<Platform, "web">, readonly string[]> = {
  bilibili: ["bilibili.com", "b23.tv", "bili2233.cn"],
  wechat: ["mp.weixin.qq.com"],
  xiaohongshu: ["xiaohongshu.com", "xhslink.com"],
  douyin: ["douyin.com", "iesdouyin.com"],
  x: ["x.com", "twitter.com", "t.co"],
  chatgpt: ["chatgpt.com", "chat.openai.com"],
  claude: ["claude.ai"],
  gemini: ["gemini.google.com"],
};

/** 认平台：按链接的域名。链接要是规范化过的（normalizeUrl 的结果）。 */
export function detectPlatform(url: string): Platform {
  const host = new URL(url).hostname.toLowerCase();
  for (const [platform, hosts] of Object.entries(PLATFORM_HOSTS)) {
    if (hosts.some((name) => host === name || host.endsWith(`.${name}`))) {
      return platform as Platform;
    }
  }
  return "web";
}

/**
 * 标题前显示哪个来源的图标：自己选了 AI 的用它；没选的按链接现算；没链接也没选的没有图标。
 * 不存认出来的平台：现算的话旧链接也有图标，改了链接也不会对不上。
 * items.platform 里只认 AI 的三个：表里原有的 bilibili 这些值不再写入，有也不看（比如在后台填的）。
 */
export function sourceOf(item: {
  platform: string;
  url: string;
}): Platform | null {
  if (isAiSource(item.platform)) return item.platform;
  return item.url === "" ? null : detectPlatform(item.url);
}

/**
 * 认不出来的网页，图标取那个网站自己的 favicon（网站根目录的 /favicon.ico，一律走 https：
 * 网页是 https 的，http 的图会被浏览器拦下）。取不到由界面换成通用的链接图标。
 */
export function faviconUrl(url: string): string {
  return `https://${new URL(url).host}/favicon.ico`;
}

/**
 * 文字里的网址：只认 http(s)，碰到中文、空白、全角标点就断开（小红书的“…/AbCd，复制本条信息”）。
 * 末尾粘着的英文标点（句号、逗号、右括号这些）不算网址的一部分，见 trimUrl。
 */
const URL_CHARS = "https?:\\/\\/[A-Za-z0-9\\-._~:/?#[\\]@!$&'()*+,;=%]+";
const URL_IN_TEXT = new RegExp(URL_CHARS, "i");
const TRAILING_PUNCTUATION = /[.,;:!?'")\]]$/;

/**
 * 去掉网址末尾粘着的英文标点。右括号要看前面有没有配对的左括号：
 * `(见 https://a.com/b)` 的括号不算，`https://en.wikipedia.org/wiki/Rust_(language)` 的算（v0.5 1.5）。
 */
function trimUrl(raw: string): string {
  let url = raw;
  while (TRAILING_PUNCTUATION.test(url)) {
    const last = url.slice(-1);
    if (last === ")" && count(url, "(") >= count(url, ")")) break;
    if (last === "]" && count(url, "[") >= count(url, "]")) break;
    url = url.slice(0, -1);
  }
  return url;
}

function count(text: string, char: string): number {
  return text.split(char).length - 1;
}

/** 粘贴进来的分享文字认出来的东西。 */
export interface PastedLink {
  /** 规范化后的链接（normalizeUrl） */
  url: string;
  platform: Platform;
  /** 能预填进描述的文字：抖音的视频文案、B站分享文字里的标题；没有是空字符串 */
  prefill: string;
}

/**
 * 从粘贴的文字里截出链接、认出平台：文字里有 http(s) 网址就取第一个；没有的话，整段是一个
 * 不带空白的网址（没写协议的也算，比如 b23.tv/xxxx）就用它。空的、截不出来的返回 null。
 */
export function parseShare(text: string): PastedLink | null {
  const found = URL_IN_TEXT.exec(text);
  let raw: string;
  if (found) {
    raw = trimUrl(found[0]);
  } else {
    raw = text.trim();
    if (raw === "" || /\s/.test(raw)) return null;
  }
  const url = normalizeUrl(raw);
  if (!url) return null;
  const platform = detectPlatform(url);
  const before = found ? text.slice(0, found.index) : "";
  return { url, platform, prefill: sharePrefill(before, platform) };
}

/** 链接前面那段分享文字里能拿来预填的：只有抖音和 B站的格式是固定的。 */
function sharePrefill(before: string, platform: Platform): string {
  if (platform === "douyin") return douyinCaption(before);
  if (platform === "bilibili") return bilibiliTitle(before);
  return "";
}

/**
 * B站的分享文字：`【标题-哔哩哔哩】 https://b23.tv/xxxx`，取方括号里的，去掉末尾的“-哔哩哔哩”。
 * 标题里常常自己带着【】，所以从第一个“【”取到最后一个“】”。
 */
function bilibiliTitle(before: string): string {
  const title = /【(.+)】\s*$/s.exec(before)?.[1];
  if (!title) return "";
  return tidy(title.replace(/\s*[-_]\s*哔哩哔哩(?:_bilibili)?\s*$/, ""));
}

/**
 * 抖音的分享文字：`7.43 复制打开抖音，看看【某某的作品】视频文案 #话题 https://v.douyin.com/xxx/ …`，
 * 前面有时还有 `KJV:/`、`a@b.Cd`、`11/09` 这样的口令。取“作品】”后面的文案，去掉话题；
 * 没有“看看【…】”的，去掉开头的口令后剩下的就是文案。文案只有话题的，退回“某某的作品”。
 */
function douyinCaption(before: string): string {
  const bracket = /看看【([^【】]*)】/.exec(before);
  let caption = bracket
    ? before.slice(bracket.index + bracket[0].length)
    : before.replace(/^(?:\s*(?:[\w.]*[@:/][\w.@:/]*|\d+(?:\.\d+)?)\s+)+/, "");
  caption = tidy(caption.replace(/#\s*[^\s#]+/g, ""));
  return caption !== "" ? caption : tidy(bracket?.[1] ?? "");
}

/** 合并多余的空白（\s 包括全角空格），去掉首尾。 */
function tidy(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** 备注、灵感按网址切开的一段：普通的字，或者一个网址（v0.5 1.5）。 */
export type TextPiece =
  | { kind: "text"; text: string }
  /** text 是原文里写的样子，url 是规范化后的（打开用这个） */
  | { kind: "url"; text: string; url: string };

/**
 * 把文字按里面的 http(s) 网址切开，拼回去和原文一字不差。认法和截分享文字一样（URL_IN_TEXT、trimUrl）；
 * 规范化不了的（比如 `http://localhost`，没有点）当普通的字。没写协议的（`github.com/a`）不认：
 * 备注里随手写的 `a.md`、`v1.2` 会被误认成网址。
 */
export function splitUrls(text: string): TextPiece[] {
  const pieces: TextPiece[] = [];
  let plain = "";
  let at = 0;
  for (const match of text.matchAll(new RegExp(URL_CHARS, "gi"))) {
    const raw = trimUrl(match[0]);
    const url = normalizeUrl(raw);
    if (!url) continue;
    plain += text.slice(at, match.index);
    if (plain !== "") pieces.push({ kind: "text", text: plain });
    plain = "";
    pieces.push({ kind: "url", text: raw, url });
    at = match.index + raw.length;
  }
  plain += text.slice(at);
  if (plain !== "") pieces.push({ kind: "text", text: plain });
  return pieces;
}

/** 网址显示出来最多几个字，多的截掉、末尾写“…”。是版面，不是规则的阈值，不进设置 */
const SHORT_URL_LENGTH = 32;

/**
 * 网址显示成什么样（v0.5 1.5）：去掉开头的 `https://`、`http://`、`www.`，去掉只有一个 `/` 的结尾；
 * 还是太长的截掉后面，留下开头（域名在最前面，一眼看得出是哪个网站）。存的、打开的仍是原文。
 */
export function shortUrl(text: string): string {
  const bare = text
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/^([^/]+)\/$/, "$1");
  return bare.length > SHORT_URL_LENGTH
    ? `${bare.slice(0, SHORT_URL_LENGTH - 1)}…`
    : bare;
}
