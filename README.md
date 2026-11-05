# lintrules

Lint rules for agentic engineering, shared as small packages that run inside ESLint and Oxlint.

A rule is a folder:

```
no-unexplained-as-never/
  lintrule.json   manifest: id, version, summary, guards, languages, linters, helpers, message, license, tags, libraries
  rule.yml        ast-grep matcher, with an optional `fix` template
  check.js        optional; runs in a QuickJS sandbox and keeps the matches that are real problems
  fixtures/
    valid/        files that must produce no reports
    invalid/      every line marked `// expect` must be reported; `<name>.fixed.ts` is the expected fix
```

## Packages

- `packages/eslint-plugin-lintrules` loads every rule in `lint-rules/` (or `$LINTRULES_DIR`) and runs it in ESLint or Oxlint.
- `packages/validator` (`lintrules-validate`) checks a rule: manifest, matcher, sandbox, fixtures on every listed linter, fixes, and libraries.
- `rules/` holds the starter rules.

## Use the plugin

```js
// eslint.config.js
import lintrules from "eslint-plugin-lintrules";

export default [
  // ...your config
  lintrules.configs.installed("eslint"),
];
```

```ts
// oxlint.config.ts
import { defineConfig } from "oxlint";
import lintrules from "eslint-plugin-lintrules";

export default defineConfig({
  jsPlugins: [{ name: "lintrules", specifier: "eslint-plugin-lintrules" }],
  rules: { ...lintrules.installedRules("oxlint") },
});
```

Each installed rule is enabled at `error`. Pass `{ severity: "warn" }` to change the default, or override one rule after the spread. A rule that fails to load or run is reported as `lintrules/rule-error`.

Every rule accepts files that may break it for now, each with a reason. A listed file that no longer breaks the rule fails lint, so the list only shrinks:

```js
"lintrules/prefer-stub-env": ["error", { exceptions: [{ file: "src/legacy/env.test.ts", reason: "not on vi.stubEnv yet" }] }],
```

Matches are cached in `node_modules/.cache/lintrules`. Set `LINTRULES_CACHE=0` to turn the cache off.

## Develop

```bash
pnpm install
pnpm build
pnpm test
pnpm validate
```
