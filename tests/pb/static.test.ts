// pb_hooks/static.pb.js：网页每次都向服务器确认，带哈希的资源照常缓存，接口不受影响。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, expect, test } from "vitest";

import { startPocketBase, type TestServer } from "./server.ts";

let pb: TestServer;
let publicDir: string;
beforeAll(async () => {
  publicDir = await mkdtemp(path.join(tmpdir(), "todo-ledger-public-"));
  await mkdir(path.join(publicDir, "assets"));
  await writeFile(path.join(publicDir, "index.html"), "<!doctype html>");
  await writeFile(path.join(publicDir, "assets", "index-abc123.js"), "");
  await writeFile(path.join(publicDir, "manifest.webmanifest"), "{}");
  pb = await startPocketBase({ publicDir });
});
afterAll(async () => {
  await pb.stop();
  await rm(publicDir, { recursive: true, force: true });
});

const cacheControl = async (pathname: string) => {
  const response = await fetch(pb.url + pathname);
  return {
    status: response.status,
    value: response.headers.get("Cache-Control"),
  };
};

test("页面和 manifest 每次都向服务器确认", async () => {
  expect(await cacheControl("/")).toEqual({ status: 200, value: "no-cache" });
  expect(await cacheControl("/index.html")).toMatchObject({
    value: "no-cache",
  });
  expect(await cacheControl("/manifest.webmanifest")).toEqual({
    status: 200,
    value: "no-cache",
  });
});

test("带哈希的资源和接口不加 no-cache", async () => {
  expect(await cacheControl("/assets/index-abc123.js")).toEqual({
    status: 200,
    value: null,
  });
  expect((await cacheControl("/api/health")).value).not.toBe("no-cache");
});

test("回退到旧版本：浏览器带着新版本的修改时间来问，页面也给全文，不回 304", async () => {
  // 旧版本的文件修改时间更早；浏览器存着的是新版本，带着它的时间来问
  const newer = {
    "If-Modified-Since": new Date(Date.now() + 86_400_000).toUTCString(),
  };
  const page = await fetch(pb.url + "/", { headers: newer });
  expect(page.status).toBe(200);
  expect(await page.text()).toBe("<!doctype html>");
  // 带哈希的资源照旧：文件名就是内容，没变就回 304
  const asset = await fetch(pb.url + "/assets/index-abc123.js", {
    headers: newer,
  });
  expect(asset.status).toBe(304);
});
