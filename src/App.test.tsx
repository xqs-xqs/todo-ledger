import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";

import App from "@/App";
import { copy } from "@/copy";

test("没登录时显示登录页，应用名来自文案文件", () => {
  const html = renderToString(<App />);

  expect(html).toContain(copy.app.name);
  expect(html).toContain(copy.login.submit);
});
