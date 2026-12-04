import js from "@eslint/js";
import vue from "eslint-plugin-vue";
import globals from "globals";

export default [
  { ignores: ["dist/", "node_modules/"] },
  js.configs.recommended,
  ...vue.configs["flat/essential"],
  {
    languageOptions: { globals: globals.browser },
    rules: {
      // The views are named after what they are (Chat, Journal, Settings...); renaming them to satisfy this adds nothing.
      "vue/multi-word-component-names": "off",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  // Tests and the Vite config run in Node.
  { files: ["**/*.test.js", "vite.config.js", "eslint.config.js"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
