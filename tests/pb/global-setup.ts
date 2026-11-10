import { ensurePocketBase } from "../../scripts/pocketbase.ts";

/** 所有测试文件开跑前先把 PocketBase 准备好，避免几个文件同时下载。 */
export default async function setup() {
  await ensurePocketBase();
}
