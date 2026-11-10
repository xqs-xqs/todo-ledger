// `npm run pb`：在本机启动 PocketBase，数据放在 pb_data/。
import { spawn } from "node:child_process";

import {
  DEV_DATA_DIR,
  ensurePocketBase,
  pocketBaseArgs,
} from "./pocketbase.ts";

const exePath = await ensurePocketBase();
const server = spawn(
  exePath,
  ["serve", "--http=127.0.0.1:8090", ...pocketBaseArgs(DEV_DATA_DIR)],
  { stdio: "inherit" },
);
server.on("exit", (code) => process.exit(code ?? 0));
