// 生成发布包 release/：PocketBase 程序、迁移、钩子、打包好的网页，加上启动脚本 pb.sh。
// 发布 workflow 先 `npm run build` 再运行它；服务器上的目录结构见 docs/deploy.md。
import { existsSync } from "node:fs";
import { chmod, copyFile, cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { ensurePocketBase, pocketBaseArgs } from "./pocketbase.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "release");

// 发布包里的 PocketBase 就是本机下载的这份，所以要在和服务器一样的平台上生成
if (`${process.platform}-${process.arch}` !== "linux-x64") {
  throw new Error("发布包要在 Linux x64 上生成（发布 workflow 就是）。");
}
if (!existsSync(path.join(ROOT, "dist", "index.html"))) {
  throw new Error("先运行 npm run build。");
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT);
await copyFile(await ensurePocketBase(), path.join(OUT, "pocketbase"));
await chmod(path.join(OUT, "pocketbase"), 0o755);
for (const dir of ["pb_migrations", "pb_hooks", "dist"]) {
  await cp(path.join(ROOT, dir), path.join(OUT, dir), { recursive: true });
}

// 服务器上发布包在 releases/<版本>/，数据在上两层的 pb_data/；pb.sh 先进到发布包里，路径都相对它
const args = pocketBaseArgs("../../pb_data", ".");
if (!args.every((arg) => /^[\w./=-]+$/.test(arg))) {
  throw new Error(`启动参数里有要转义的字符：${args.join(" ")}`);
}
await writeFile(
  path.join(OUT, "pb.sh"),
  `#!/bin/sh
# 由 scripts/release.ts 生成，参数和本机 npm run pb 同源（scripts/pocketbase.ts 的 pocketBaseArgs）。
# 用法：pb.sh serve <域名>（systemd 服务就是这样启动的）；pb.sh superuser upsert <邮箱> <密码>
set -eu
cd "$(dirname "$(readlink -f "$0")")"
exec ./pocketbase "$@" ${args.join(" ")}
`,
  { mode: 0o755 },
);

console.log(`发布包已生成：${OUT}`);
