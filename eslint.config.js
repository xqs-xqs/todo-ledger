import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    "dist",
    "release",
    ".pocketbase",
    "pb_data",
    "src-tauri/target",
    "src-tauri/gen",
  ]),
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
        project: [
          "./tsconfig.json",
          "./tsconfig.node.json",
          "./tsconfig.sw.json",
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // domain 是纯函数：“现在”由调用方传进来，不碰界面和网络
    files: ["src/domain/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: "domain 里不取当前时间，让调用方把时间传进来。",
        },
        {
          selector: "MemberExpression[object.name='Date'][property.name='now']",
          message: "domain 里不取当前时间，让调用方把时间传进来。",
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(react|react-dom|pocketbase)(/|$)",
              message: "domain 不依赖界面和网络。",
            },
          ],
        },
      ],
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
        TextField: "readonly",
        SelectField: "readonly",
        BoolField: "readonly",
        NumberField: "readonly",
        onRecordCreateRequest: "readonly",
        onRecordUpdateRequest: "readonly",
        routerUse: "readonly",
        routerAdd: "readonly",
        onBackupCreate: "readonly",
        cronAdd: "readonly",
        MailerMessage: "readonly",
        DateTime: "readonly",
        $app: "readonly",
        $os: "readonly",
        $apis: "readonly",
        $filepath: "readonly",
        ApiError: "readonly",
        BadRequestError: "readonly",
        ValidationError: "readonly",
        $dbx: "readonly",
        require: "readonly",
        module: "readonly",
        __hooks: "readonly",
      },
    },
  },
]);
