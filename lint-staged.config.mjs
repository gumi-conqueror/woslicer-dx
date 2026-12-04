// pre-commit checks only; tasks must never rewrite, fix, or git add staged
// content. The --concurrent false flag
// on the lint:staged script keeps every group and task strictly serial.
export default {
  // Staged code is linted, then checked against the committed formatter state.
  '*.{ts,tsx,mts,cts,js,mjs,cjs,vue}': ['eslint --max-warnings 0', 'oxfmt --check'],
  // Other managed text (css/html/json/yml) is formatter-owned; format check only.
  '*.{css,html,json,jsonc,yml,yaml}': ['oxfmt --check'],
  // A staged tool configuration changes the result for every file, so the
  // whole repository is checked instead of the staged files.
  '{eslint.config.mjs,.oxfmtrc.json,tsconfig.json,tsconfig.app.json,tsconfig.tests.json,tsconfig.lint.json,tsconfig.lint.shims.d.ts,package.json,package-lock.json,vite.config.mts,vitest.config.mts,playwright.app.config.mts}':
    () => ['npm run lint', 'npm run format:check'],
};
