// 备注的格式（v0.4 1.4）：存的是纯文本，显示时认出三种行。
// - `- ` 开头：分点列表
// - `1. ` 开头（任意数字）：编号列表，显示写的那个数
// - `- [ ]`、`- [x]` 开头：勾选清单，在卡片上点一下就勾上或取消（算编辑，改的还是这段纯文本）
// 别的 markdown（标题、加粗、表格、图片）不认，照原样显示。只认行首，缩进的行不算（不做多级列表）。

export type NoteLine =
  | { kind: "text"; text: string }
  | { kind: "bullet"; text: string }
  | { kind: "ordered"; number: number; text: string }
  | { kind: "check"; checked: boolean; text: string };

/** 连着的同一种行合成一块：一段文字、一个分点列表、一个编号列表、一张清单。line 是在备注里的第几行（从 0 起） */
export type NoteBlock =
  | { kind: "text"; lines: { line: number; text: string }[] }
  | { kind: "bullet"; items: { line: number; text: string }[] }
  | { kind: "ordered"; items: { line: number; number: number; text: string }[] }
  | {
      kind: "check";
      items: { line: number; checked: boolean; text: string }[];
    };

const CHECK = /^- \[( |x|X)\](?: (.*))?$/;
const BULLET = /^- (.*)$/;
const ORDERED = /^(\d{1,9})\. (.*)$/;

/** 一行是哪一种。 */
export function parseLine(line: string): NoteLine {
  const check = CHECK.exec(line);
  if (check) {
    return { kind: "check", checked: check[1] !== " ", text: check[2] ?? "" };
  }
  const bullet = BULLET.exec(line);
  if (bullet) return { kind: "bullet", text: bullet[1] ?? "" };
  const ordered = ORDERED.exec(line);
  if (ordered) {
    return {
      kind: "ordered",
      number: Number(ordered[1]),
      text: ordered[2] ?? "",
    };
  }
  return { kind: "text", text: line };
}

/** 按行认出格式，连着的同一种行合成一块。 */
export function parseNote(note: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  note.split("\n").forEach((raw, line) => {
    const parsed = parseLine(raw);
    const last = blocks.at(-1);
    if (parsed.kind === "text") {
      const entry = { line, text: parsed.text };
      if (last?.kind === "text") last.lines.push(entry);
      else blocks.push({ kind: "text", lines: [entry] });
    } else if (parsed.kind === "bullet") {
      const entry = { line, text: parsed.text };
      if (last?.kind === "bullet") last.items.push(entry);
      else blocks.push({ kind: "bullet", items: [entry] });
    } else if (parsed.kind === "ordered") {
      const entry = { line, number: parsed.number, text: parsed.text };
      if (last?.kind === "ordered") last.items.push(entry);
      else blocks.push({ kind: "ordered", items: [entry] });
    } else {
      const entry = { line, checked: parsed.checked, text: parsed.text };
      if (last?.kind === "check") last.items.push(entry);
      else blocks.push({ kind: "check", items: [entry] });
    }
  });
  return blocks;
}

/** 备注里有没有清单（有的话，卡片上的勾选框能点）。 */
export function hasChecklist(note: string): boolean {
  return note.split("\n").some((line) => CHECK.test(line));
}

/**
 * 勾上或取消第 line 行的清单项：只换方括号里的那个字，别的一字不动。
 * 这一行不是清单项（别处刚把备注改了，行对不上）时返回 null，界面不提交。
 */
export function toggleCheck(note: string, line: number): string | null {
  const lines = note.split("\n");
  const target = lines[line];
  if (target === undefined) return null;
  const check = CHECK.exec(target);
  if (!check) return null;
  lines[line] = `- [${check[1] === " " ? "x" : " "}]${target.slice(5)}`;
  return lines.join("\n");
}
