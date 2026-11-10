import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";

import App from "@/App";
import { copy } from "@/copy";

test("空壳页面能渲染，应用名来自文案文件", () => {
  const html = renderToString(<App />);

  expect(html).toContain(copy.app.name);
  expect(html).toContain(copy.app.tagline);
});
