// 应用里唯一的 PocketBase 客户端。
// 前端和 PocketBase 同源：开发时 Vite 把 /api 转给本机的 8090，部署后网页本来就由 PocketBase 托管。
import PocketBase from "pocketbase";

export const pb = new PocketBase("/");

// 重复请求由 TanStack Query 管，关掉 SDK 自带的“同一路径的旧请求自动取消”
pb.autoCancellation(false);
