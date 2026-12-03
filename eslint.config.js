import js from "@eslint/js";
import globals from "globals";
import pluginVue from "eslint-plugin-vue";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  // The backend has its own ESLint config and runs `npm run lint` separately.
  globalIgnores(["dist", "dist-ssr", "coverage", "backend"]),
  {
    files: ["**/*.{js,mjs,cjs,vue}"],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: globals.browser,
    },
  },
  pluginVue.configs["flat/essential"],
  {
    // Page and layout components are named after their routes (Home, Cart,
    // Login, ...). Renaming them only to satisfy this style rule would churn
    // router imports without any behaviour benefit.
    files: ["src/pages/**/*.vue", "src/components/**/*.vue", "src/App.vue"],
    rules: {
      "vue/multi-word-component-names": "off",
    },
  },
  {
    // Build tooling and Node test files run in Node, not the browser.
    files: ["vite.config.js", "eslint.config.js", "**/*.test.js"],
    languageOptions: {
      globals: globals.node,
    },
  },
]);
