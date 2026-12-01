import { describe, expect, test } from "vitest";

import { hasChecklist, parseLine, parseNote, toggleCheck } from "./note";

describe("一行是哪一种", () => {
  test("`- ` 开头是分点", () => {
    expect(parseLine("- 买牛奶")).toEqual({ kind: "bullet", text: "买牛奶" });
  });

  test("`1. ` 开头是编号，显示写的那个数", () => {
    expect(parseLine("1. 乙")).toEqual({
      kind: "ordered",
      number: 1,
      text: "乙",
    });
    expect(parseLine("12. 第十二")).toEqual({
      kind: "ordered",
      number: 12,
      text: "第十二",
    });
  });

  test("`- [ ]`、`- [x]`、`- [X]` 是清单项", () => {
    expect(parseLine("- [ ] 甲")).toEqual({
      kind: "check",
      checked: false,
      text: "甲",
    });
    expect(parseLine("- [x] 甲")).toEqual({
      kind: "check",
      checked: true,
      text: "甲",
    });
    expect(parseLine("- [X] 甲").kind).toBe("check");
  });

  test("只有方框、后面没写字的也是清单项", () => {
    expect(parseLine("- [ ]")).toEqual({
      kind: "check",
      checked: false,
      text: "",
    });
  });

  test("不认的照原样是文字：缩进的、没有空格的、别的 markdown", () => {
    for (const line of [
      "  - 缩进的",
      "-没空格",
      "1.没空格",
      "# 标题",
      "**加粗**",
      "* 星号",
      "",
    ]) {
      expect(parseLine(line), line).toEqual({ kind: "text", text: line });
    }
  });

  test("方括号写得不对的不是清单，开头是 `- `，算分点", () => {
    expect(parseLine("- [ ]没空格")).toEqual({
      kind: "bullet",
      text: "[ ]没空格",
    });
    expect(parseLine("- [y] 不是勾")).toEqual({
      kind: "bullet",
      text: "[y] 不是勾",
    });
  });
});

describe("合成块", () => {
  test("连着的同一种行合成一块，记着每行在备注里是第几行", () => {
    const note = [
      "开头一段",
      "第二行",
      "- 甲",
      "- 乙",
      "1. 一",
      "- [ ] 丙",
      "- [x] 丁",
      "结尾",
    ].join("\n");

    expect(parseNote(note)).toEqual([
      {
        kind: "text",
        lines: [
          { line: 0, text: "开头一段" },
          { line: 1, text: "第二行" },
        ],
      },
      {
        kind: "bullet",
        items: [
          { line: 2, text: "甲" },
          { line: 3, text: "乙" },
        ],
      },
      { kind: "ordered", items: [{ line: 4, number: 1, text: "一" }] },
      {
        kind: "check",
        items: [
          { line: 5, checked: false, text: "丙" },
          { line: 6, checked: true, text: "丁" },
        ],
      },
      { kind: "text", lines: [{ line: 7, text: "结尾" }] },
    ]);
  });

  test("清单和分点不合在一起：分点后面紧跟清单是两块", () => {
    const kinds = parseNote("- 甲\n- [ ] 乙").map((block) => block.kind);
    expect(kinds).toEqual(["bullet", "check"]);
  });

  test("空行也是文字，会把两个列表隔开", () => {
    const kinds = parseNote("- 甲\n\n- 乙").map((block) => block.kind);
    expect(kinds).toEqual(["bullet", "text", "bullet"]);
  });

  test("空的备注是一段空文字", () => {
    expect(parseNote("")).toEqual([
      { kind: "text", lines: [{ line: 0, text: "" }] },
    ]);
  });
});

describe("勾清单", () => {
  const note = "要带的：\n- [ ] 护照\n- [x] 充电器\n- 别忘了";

  test("勾上一项：只换方括号里的字，别的行不动", () => {
    expect(toggleCheck(note, 1)).toBe(
      "要带的：\n- [x] 护照\n- [x] 充电器\n- 别忘了",
    );
  });

  test("取消一项", () => {
    expect(toggleCheck(note, 2)).toBe(
      "要带的：\n- [ ] 护照\n- [ ] 充电器\n- 别忘了",
    );
  });

  test("大写的 X 取消后是空格", () => {
    expect(toggleCheck("- [X] 甲", 0)).toBe("- [ ] 甲");
  });

  test("后面没写字的方框也能勾", () => {
    expect(toggleCheck("- [ ]", 0)).toBe("- [x]");
  });

  test("那一行不是清单项、或者没有那一行：null（别处刚改了备注，行对不上）", () => {
    expect(toggleCheck(note, 0)).toBeNull();
    expect(toggleCheck(note, 3)).toBeNull();
    expect(toggleCheck(note, 9)).toBeNull();
  });

  test("有没有清单", () => {
    expect(hasChecklist(note)).toBe(true);
    expect(hasChecklist("- 甲\n1. 乙")).toBe(false);
  });
});
