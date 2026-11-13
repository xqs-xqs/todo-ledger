import { expect, test } from "vitest";

import { likePattern } from "./search";

test("likePattern：两头加 %，词里的 \\ % _ 都转义", () => {
  expect(likePattern("周报")).toBe("%周报%");
  expect(likePattern("100%")).toBe("%100\\%%");
  expect(likePattern("a_b")).toBe("%a\\_b%");
  expect(likePattern("C:\\temp")).toBe("%C:\\\\temp%");
});
