import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["dist", ".pocketbase", "pb_data"]),
  js.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      tseslint.configs.recommendedTypeChecked,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      parserOptions: {
        // 带类型信息的规则（比如漏掉 await 的 Promise）需要读 tsconfig
        project: ["./tsconfig.json", "./tsconfig.node.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // 迁移和钩子跑在 PocketBase 内置的 JS 引擎里，这些名字由它提供
    files: ["pb_migrations/**/*.js", "pb_hooks/**/*.js"],
    languageOptions: {
      globals: {
        migrate: "readonly",
        Collection: "readonly",
        Record: "readonly",
        RelationField: "readonly",
      },
    },
  },
]);
