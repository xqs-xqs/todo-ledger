import { defineConfig } from "vitest/config";

// 集成测试：每个测试文件起一个真实的 PocketBase，见 tests/pb/server.ts
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/pb/**/*.test.ts"],
    globalSetup: ["tests/pb/global-setup.ts"],
    // 第一次运行要下载 PocketBase
    hookTimeout: 120_000,
  },
});
