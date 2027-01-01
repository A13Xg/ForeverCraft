import js from "@eslint/js";
import globals from "globals";

// Layer rules from docs/BUILDSPEC.md §3.
const coreRestrictions = {
  files: ["src/core/**/*.js"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: ["**/client/**", "**/scripts/**", "node:*"],
        paths: ["fs", "path", "electron"],
      },
    ],
    "no-restricted-globals": ["error", "document", "window", "localStorage"],
  },
};

const clientRestrictions = {
  files: ["src/client/**/*.js"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: ["node:*", "**/scripts/**"],
        paths: ["fs", "path", "electron"],
      },
    ],
  },
};

export default [
  { ignores: ["node_modules/", "dist/", "out/", "data/"] },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "module",
      globals: { ...globals.node, ...globals.browser },
    },
  },
  coreRestrictions,
  clientRestrictions,
];
