import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";

import { NoteText } from "./note-text";

const NOTE = "要带的：\n- 衣服\n1. 先订票\n- [ ] 护照\n- [x] 充电器";

test("分点、编号、清单按列表显示，编号用写的那个数", () => {
  const html = renderToString(<NoteText text={NOTE} />);

  expect(html).toContain("<ul");
  expect(html).toContain('<ol class="list-decimal pl-5"><li value="1"');
  expect(html).toContain("护照");
  // 原样的 markdown 符号不显示出来
  expect(html).not.toContain("- [ ]");
});

test("给了 onToggle 才有能点的勾选框，没给的只是个样子", () => {
  const clickable = renderToString(
    <NoteText text={NOTE} onToggle={() => undefined} />,
  );
  expect(clickable.match(/role="checkbox"/g)).toHaveLength(2);
  expect(clickable).toContain('aria-checked="true"');

  const readonly = renderToString(<NoteText text={NOTE} />);
  expect(readonly).not.toContain('role="checkbox"');
  expect(readonly).not.toContain("<button");
});
