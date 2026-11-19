import { expect, test } from "vitest";

import { newVersionAction } from "./appVersion";

const idle = { busy: false, reloadedFor: null };

test("服务器上还是这个版本：什么都不做", () => {
  expect(newVersionAction({ running: "aaa", latest: "aaa", ...idle })).toBe(
    "none",
  );
});

test("换了版本、现在刷新不会丢东西：直接刷新", () => {
  expect(newVersionAction({ running: "aaa", latest: "bbb", ...idle })).toBe(
    "reload",
  );
});

test("回退到旧版本也算换了：照样刷新", () => {
  expect(
    newVersionAction({
      running: "new",
      latest: "old",
      busy: false,
      reloadedFor: "new",
    }),
  ).toBe("reload");
});

test("换了版本、正忙（开着对话框、正在输入、写入没等到回复）：只提示，点了再刷新", () => {
  expect(
    newVersionAction({
      running: "aaa",
      latest: "bbb",
      busy: true,
      reloadedFor: null,
    }),
  ).toBe("prompt");
});

test("为这个版本自动刷新过，拿到的还是旧页面：只提示，不再自动刷新，免得一直刷", () => {
  expect(
    newVersionAction({
      running: "aaa",
      latest: "bbb",
      busy: false,
      reloadedFor: "bbb",
    }),
  ).toBe("prompt");
});

test("刷新过的是更早的一个版本：这次照样自动刷新", () => {
  expect(
    newVersionAction({
      running: "bbb",
      latest: "ccc",
      busy: false,
      reloadedFor: "bbb",
    }),
  ).toBe("reload");
});
