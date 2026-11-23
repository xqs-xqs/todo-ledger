import { expect, test } from "vitest";

import { assetUrls, isNewVersion } from "./newVersion";

const page = (script: string, style: string) => `<head>
    <link rel="icon" href="/icons/icon.svg" type="image/svg+xml" />
    <script type="module" crossorigin src="/assets/${script}"></script>
    <link rel="stylesheet" crossorigin href="/assets/${style}">
  </head>`;

test("取出页面引用的打包文件，图标这些不算", () => {
  expect(assetUrls(page("index-aaa.js", "index-aaa.css"))).toEqual([
    "/assets/index-aaa.js",
    "/assets/index-aaa.css",
  ]);
});

test("服务器上的页面和这一页引用的一样：没换版本", () => {
  const running = assetUrls(page("index-aaa.js", "index-aaa.css"));
  expect(isNewVersion(running, running)).toBe(false);
});

test("脚本或样式换了名字：换了版本，回退到旧版本也一样", () => {
  const running = assetUrls(page("index-aaa.js", "index-aaa.css"));
  expect(
    isNewVersion(running, assetUrls(page("index-bbb.js", "index-aaa.css"))),
  ).toBe(true);
  expect(
    isNewVersion(running, assetUrls(page("index-aaa.js", "index-bbb.css"))),
  ).toBe(true);
});

test("这一页运行中多加载了别的文件：不算换了版本", () => {
  const latest = assetUrls(page("index-aaa.js", "index-aaa.css"));
  expect(isNewVersion([...latest, "/assets/chunk-ccc.js"], latest)).toBe(false);
});

test("开发时这一页没有打包文件、没取到正常的页面：都不算", () => {
  const built = assetUrls(page("index-aaa.js", "index-aaa.css"));
  expect(isNewVersion([], built)).toBe(false);
  expect(isNewVersion(built, assetUrls("<html>出错了</html>"))).toBe(false);
});
