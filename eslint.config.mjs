import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

// The community directory runs these rules on every release.
export default defineConfig([
  globalIgnores(["node_modules", "dist", "main.js", "**/*.mjs"]),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ["tests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          allowForKnownSafeCalls: [
            { from: "package", name: "test", package: "node:test" },
          ],
        },
      ],
    },
  },
  {
    // keyCode is deprecated, but Obsidian matches hotkeys by it.
    files: ["**/hotkeys*.ts"],
    rules: { "@typescript-eslint/no-deprecated": "off" },
  },
]);
