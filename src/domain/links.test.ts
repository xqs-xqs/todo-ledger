import { describe, expect, test } from "vitest";

import {
  detectPlatform,
  faviconUrl,
  isAiSource,
  normalizeUrl,
  parseShare,
  shortUrl,
  sourceOf,
  splitUrls,
} from "./links";

describe("normalizeUrl：链接", () => {
  test("完整的网址原样留下（规范化写法）", () => {
    expect(normalizeUrl(" https://www.bilibili.com/video/BV1xx ")).toBe(
      "https://www.bilibili.com/video/BV1xx",
    );
  });

  test("没写协议的补上 https://", () => {
    expect(normalizeUrl("mp.weixin.qq.com/s/abc")).toBe(
      "https://mp.weixin.qq.com/s/abc",
    );
    expect(normalizeUrl("example.com:8080/x")).toBe(
      "https://example.com:8080/x",
    );
  });

  test("空的是空字符串；不像网址的是 null", () => {
    expect(normalizeUrl("  ")).toBe("");
    expect(normalizeUrl("随便写的字")).toBeNull();
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("ftp://example.com/file")).toBeNull();
  });
});

describe("parseShare：从分享文字里截链接", () => {
  // 样本照各平台 App 里“分享 → 复制链接”给出的文字写的，口令、编号是编的
  test("B站 App：方括号里的标题拿来预填", () => {
    expect(
      parseShare(
        "【【夏娜/绯色の空】遗忘的夏娜，15年后还有人能记得吗？-哔哩哔哩】 https://b23.tv/aB3dE5f",
      ),
    ).toEqual({
      url: "https://b23.tv/aB3dE5f",
      platform: "bilibili",
      prefill: "【夏娜/绯色の空】遗忘的夏娜，15年后还有人能记得吗？",
    });
  });

  test("B站网页版复制的链接：带参数原样留着，没有可预填的", () => {
    expect(
      parseShare(
        "https://www.bilibili.com/video/BV1Q541167Qg/?share_source=copy_web&vd_source=0123abcd",
      ),
    ).toEqual({
      url: "https://www.bilibili.com/video/BV1Q541167Qg/?share_source=copy_web&vd_source=0123abcd",
      platform: "bilibili",
      prefill: "",
    });
  });

  test("抖音：取“作品】”后面的文案，去掉话题和后面的话术", () => {
    expect(
      parseShare(
        "7.43 KJV:/ 复制打开抖音，看看【小周的作品】周末去爬了梧桐山，云海太美了 #深圳 #爬山 # 云海  https://v.douyin.com/iRNBho6u/ 复制此链接，打开Dou音搜索，直接观看视频！",
      ),
    ).toEqual({
      url: "https://v.douyin.com/iRNBho6u/",
      platform: "douyin",
      prefill: "周末去爬了梧桐山，云海太美了",
    });
  });

  test("抖音：新格式没有“看看【…】”，去掉开头的口令", () => {
    expect(
      parseShare(
        "0.25 01/12 D@h.bA EHv:/ 三分钟学会番茄炒蛋 # 家常菜 # 美食教程  https://v.douyin.com/iAbCdEf/ 复制此链接，打开Dou音搜索，直接观看视频！",
      )?.prefill,
    ).toBe("三分钟学会番茄炒蛋");
  });

  test("抖音：文案只有话题的，退回“某某的作品”", () => {
    expect(
      parseShare(
        "2.87 复制打开抖音，看看【小周的作品】#日常 #vlog https://v.douyin.com/iXyZ123/",
      )?.prefill,
    ).toBe("小周的作品");
  });

  test("小红书：网址后面紧跟着中文逗号，断在逗号前；不预填", () => {
    expect(
      parseShare(
        "52 小周发布了一篇小红书笔记，快来看吧！ 😆 Ab12Cd 😆 http://xhslink.com/a/AbCdEf，复制本条信息，打开【小红书】App查看精彩内容！",
      ),
    ).toEqual({
      url: "http://xhslink.com/a/AbCdEf",
      platform: "xiaohongshu",
      prefill: "",
    });
  });

  test("公众号、X：只有链接", () => {
    expect(
      parseShare("https://mp.weixin.qq.com/s/krGl43lntJvuzU_lHtg1nA"),
    ).toEqual({
      url: "https://mp.weixin.qq.com/s/krGl43lntJvuzU_lHtg1nA",
      platform: "wechat",
      prefill: "",
    });
    expect(
      parseShare("https://x.com/someone/status/1859000000000000000?s=46"),
    ).toMatchObject({ platform: "x", prefill: "" });
  });

  test("末尾粘着的英文标点不算网址", () => {
    expect(parseShare("看这个（https://example.com/a）.")?.url).toBe(
      "https://example.com/a",
    );
    expect(parseShare("see https://example.com/post.")?.url).toBe(
      "https://example.com/post",
    );
  });

  test("右括号前面有配对的左括号，算网址的一部分（v0.5 1.5）", () => {
    expect(
      parseShare("见 https://en.wikipedia.org/wiki/Rust_(language)")?.url,
    ).toBe("https://en.wikipedia.org/wiki/Rust_(language)");
    expect(parseShare("(见 https://example.com/a)")?.url).toBe(
      "https://example.com/a",
    );
  });

  test("没写协议的一整段网址也认", () => {
    expect(parseShare(" b23.tv/aB3dE5f ")).toEqual({
      url: "https://b23.tv/aB3dE5f",
      platform: "bilibili",
      prefill: "",
    });
  });

  test("截不出链接的是 null", () => {
    expect(parseShare("")).toBeNull();
    expect(parseShare("   ")).toBeNull();
    expect(parseShare("随便写的一句话")).toBeNull();
    expect(parseShare("example 点 com")).toBeNull();
  });

  test("文字里有好几个链接，取第一个", () => {
    expect(
      parseShare("https://b23.tv/first 和 https://b23.tv/second")?.url,
    ).toBe("https://b23.tv/first");
  });
});

describe("detectPlatform：按域名认平台", () => {
  test.each([
    ["https://www.bilibili.com/video/BV1Q541167Qg", "bilibili"],
    ["https://m.bilibili.com/video/BV1Q541167Qg", "bilibili"],
    ["https://b23.tv/aB3dE5f", "bilibili"],
    ["https://bili2233.cn/aB3dE5f", "bilibili"],
    ["https://mp.weixin.qq.com/s/abc", "wechat"],
    ["https://www.xiaohongshu.com/explore/abc", "xiaohongshu"],
    ["http://xhslink.com/a/abc", "xiaohongshu"],
    ["https://v.douyin.com/abc/", "douyin"],
    ["https://www.iesdouyin.com/share/video/1/", "douyin"],
    ["https://x.com/a/status/1", "x"],
    ["https://twitter.com/a/status/1", "x"],
    ["https://t.co/abc", "x"],
    ["https://chatgpt.com/share/abc", "chatgpt"],
    ["https://chat.openai.com/share/abc", "chatgpt"],
    ["https://claude.ai/share/abc", "claude"],
    ["https://gemini.google.com/share/abc", "gemini"],
    ["https://example.com/", "web"],
    // 只是名字里带着的不算
    ["https://notbilibili.com/", "web"],
    ["https://weixin.qq.com/", "web"],
    ["https://box.com/", "web"],
    ["https://google.com/", "web"],
  ])("%s → %s", (url, platform) => {
    expect(detectPlatform(url)).toBe(platform);
  });
});

describe("sourceOf：标题前的来源图标", () => {
  test("自己选了 AI 的用它，不管链接是什么", () => {
    expect(sourceOf({ platform: "claude", url: "" })).toBe("claude");
    expect(
      sourceOf({ platform: "gemini", url: "https://chatgpt.com/share/a" }),
    ).toBe("gemini");
  });

  test("没选的按链接现算；没链接也没选的没有图标", () => {
    expect(sourceOf({ platform: "", url: "https://b23.tv/aB3dE5f" })).toBe(
      "bilibili",
    );
    expect(sourceOf({ platform: "", url: "https://example.com/a" })).toBe(
      "web",
    );
    expect(sourceOf({ platform: "", url: "" })).toBeNull();
  });

  test("存着的不是 AI 的（比如在后台填的）：不看，按链接算", () => {
    expect(
      sourceOf({ platform: "bilibili", url: "https://v.douyin.com/x/" }),
    ).toBe("douyin");
    expect(sourceOf({ platform: "web", url: "" })).toBeNull();
  });

  test("isAiSource：只有三个 AI", () => {
    expect(isAiSource("chatgpt")).toBe(true);
    expect(isAiSource("bilibili")).toBe(false);
    expect(isAiSource("")).toBe(false);
  });
});

describe("faviconUrl：认不出来的网页用网站自己的图标", () => {
  test("网站根目录的 favicon.ico，一律 https，端口留着", () => {
    expect(faviconUrl("https://github.com/a/b?c=1")).toBe(
      "https://github.com/favicon.ico",
    );
    expect(faviconUrl("http://example.com/a")).toBe(
      "https://example.com/favicon.ico",
    );
    expect(faviconUrl("https://example.com:8443/a")).toBe(
      "https://example.com:8443/favicon.ico",
    );
  });
});

describe("splitUrls：备注和灵感里的网址（v0.5 1.5）", () => {
  test("按网址切开，拼回去和原文一样", () => {
    const text = "看 https://github.com/xxx/yyy 的 README";
    const pieces = splitUrls(text);
    expect(pieces).toEqual([
      { kind: "text", text: "看 " },
      {
        kind: "url",
        text: "https://github.com/xxx/yyy",
        url: "https://github.com/xxx/yyy",
      },
      { kind: "text", text: " 的 README" },
    ]);
    expect(pieces.map((piece) => piece.text).join("")).toBe(text);
  });

  test("中文紧贴着网址：中文和全角标点不算进网址", () => {
    expect(splitUrls("参考https://a.com/b，还有https://c.com就行")).toEqual([
      { kind: "text", text: "参考" },
      { kind: "url", text: "https://a.com/b", url: "https://a.com/b" },
      { kind: "text", text: "，还有" },
      { kind: "url", text: "https://c.com", url: "https://c.com/" },
      { kind: "text", text: "就行" },
    ]);
  });

  test("末尾的英文标点留在字里，配对的括号留在网址里", () => {
    expect(splitUrls("(see https://a.com/x).")).toEqual([
      { kind: "text", text: "(see " },
      { kind: "url", text: "https://a.com/x", url: "https://a.com/x" },
      { kind: "text", text: ")." },
    ]);
    expect(splitUrls("https://en.wikipedia.org/wiki/Rust_(language)")).toEqual([
      {
        kind: "url",
        text: "https://en.wikipedia.org/wiki/Rust_(language)",
        url: "https://en.wikipedia.org/wiki/Rust_(language)",
      },
    ]);
  });

  test("没写协议的、规范化不了的不认", () => {
    expect(splitUrls("改 a.md 和 github.com/a")).toEqual([
      { kind: "text", text: "改 a.md 和 github.com/a" },
    ]);
    expect(splitUrls("本机 http://localhost:8090 起着")).toEqual([
      { kind: "text", text: "本机 http://localhost:8090 起着" },
    ]);
  });

  test("没有网址的、空的", () => {
    expect(splitUrls("随便写的一句话")).toEqual([
      { kind: "text", text: "随便写的一句话" },
    ]);
    expect(splitUrls("")).toEqual([]);
  });

  test("换行留在字里", () => {
    expect(splitUrls("https://a.com\n下一行")).toEqual([
      { kind: "url", text: "https://a.com", url: "https://a.com/" },
      { kind: "text", text: "\n下一行" },
    ]);
  });
});

describe("shortUrl：网址显示成什么样", () => {
  test("去掉协议、www. 和只有一个 / 的结尾", () => {
    expect(shortUrl("https://www.example.com/")).toBe("example.com");
    expect(shortUrl("http://github.com/a/b")).toBe("github.com/a/b");
    expect(shortUrl("https://github.com/a/b/")).toBe("github.com/a/b/");
  });

  test("太长的截掉后面，留下开头，末尾写“…”", () => {
    const long =
      "https://example.com/a/very/long/path/that/goes/on/and/on?with=query";
    const short = shortUrl(long);
    expect(short).toHaveLength(32);
    expect(short).toBe("example.com/a/very/long/path/th…");
  });
});
