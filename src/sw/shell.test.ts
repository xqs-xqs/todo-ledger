import { expect, test } from "vitest";

import { SHELL_PAGE, shellUrls, stalePaths, strategyFor } from "./shell";

const ORIGIN = "https://todo.example.com";
const at = (path: string, origin = ORIGIN) => new URL(path, origin);

test("打开页面：先问网络，没网时用缓存的", () => {
  expect(strategyFor("GET", at("/"), ORIGIN, "navigate")).toBe("page");
  expect(strategyFor("GET", at("/?from=home"), ORIGIN, "navigate")).toBe(
    "page",
  );
});

test("打包文件：缓存里有就直接用", () => {
  expect(
    strategyFor("GET", at("/assets/index-aaa.js"), ORIGIN, "no-cors"),
  ).toBe("asset");
});

test("图标、manifest：先问网络，没网时用缓存的", () => {
  expect(strategyFor("GET", at("/icons/icon.svg"), ORIGIN, "no-cors")).toBe(
    "static",
  );
  expect(strategyFor("GET", at("/manifest.webmanifest"), ORIGIN, "cors")).toBe(
    "static",
  );
});

test("接口、后台、别的网站、不是 GET 的：不管", () => {
  expect(strategyFor("GET", at("/api/health"), ORIGIN, "cors")).toBe("pass");
  expect(strategyFor("GET", at("/api/realtime"), ORIGIN, "cors")).toBe("pass");
  expect(strategyFor("GET", at("/_/"), ORIGIN, "navigate")).toBe("pass");
  expect(strategyFor("POST", at("/api/batch"), ORIGIN, "cors")).toBe("pass");
  expect(
    strategyFor("GET", at("/x.png", "https://i0.hdslb.com"), ORIGIN, "no-cors"),
  ).toBe("pass");
});

test("页面里 fetch 服务器上的 index.html（看有没有新版本）：不管，要的是服务器上现在的", () => {
  expect(strategyFor("GET", at("/"), ORIGIN, "cors")).toBe("pass");
  expect(strategyFor("GET", at("/index.html"), ORIGIN, "cors")).toBe("pass");
});

const page = `<!doctype html>
<html lang="zh-CN">
  <head>
    <link rel="icon" href="/icons/icon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <script type="module" crossorigin src="/assets/index-aaa.js"></script>
    <link rel="stylesheet" crossorigin href="/assets/index-aaa.css">
    <link rel="preconnect" href="//fonts.example.com">
    <a href="https://example.com/">x</a>
  </head>
</html>`;

test("一版网页由页面引用的同源文件组成：打包文件、图标、manifest", () => {
  expect(shellUrls(page)).toEqual([
    "/icons/icon.svg",
    "/icons/apple-touch-icon.png",
    "/manifest.webmanifest",
    "/assets/index-aaa.js",
    "/assets/index-aaa.css",
  ]);
});

test("同一个文件引用两次只算一次", () => {
  expect(
    shellUrls(`<script src="/assets/a.js"></script><link href="/assets/a.js">`),
  ).toEqual(["/assets/a.js"]);
});

test("换了一版：上一版的打包文件不再用得上，页面本身留着", () => {
  const cached = [
    SHELL_PAGE,
    "/icons/icon.svg",
    "/assets/index-aaa.js",
    "/assets/index-aaa.css",
    "/assets/index-bbb.js",
  ];
  const current = ["/icons/icon.svg", "/assets/index-bbb.js"];
  expect(stalePaths(cached, current)).toEqual([
    "/assets/index-aaa.js",
    "/assets/index-aaa.css",
  ]);
});
