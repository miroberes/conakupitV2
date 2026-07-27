# Dependency upgrade, part 1: ESLint 8→9 (flat config) + Prettier 2→3

Date: 2026-07-27

## Context

A broader "update all dependencies" request surfaced that nearly every major dependency in this project has a major-version upgrade available (React, react-router-dom, Vite, Firebase, ESLint, Prettier — see `npm outdated` output from this session). Bumping all of them in one pass would make any resulting regression impossible to isolate, so the work was decomposed into five independent sub-projects, each with its own spec → plan → implementation cycle:

1. **ESLint + Prettier tooling migration** (this spec)
2. Vite + `@vitejs/plugin-react` + `vite-plugin-pwa`
3. Firebase SDK 11→12
4. React + react-dom 18→19
5. react-router-dom 6→7

This order was chosen as least-risky-first: tooling changes are dev-only (no runtime/user-facing risk) but touch the whole repo via reformatting, so doing them before any behavioral changes avoids tangling a mechanical reformat diff with a real code change.

## Scope

In scope:

- Upgrade ESLint `8.57.1` → `9.39.x`. `9.39.x` (not the newest `10.8.0`) was chosen because `eslint-plugin-react`, `eslint-plugin-jsx-a11y`, and `eslint-plugin-import`/`-x` only declare peer support up to ESLint `^9` today; only `eslint-plugin-react-hooks` supports `^10`. Revisit ESLint 10 once the rest of the plugin ecosystem catches up.
- Drop `eslint-config-airbnb` (latest `19.0.4` peer-depends on ESLint `^7.32.0 || ^8.2.0` only — it does not support ESLint 9/10 and has not been updated for flat config). Replace with a flat-config-native rule set assembled from individual plugins.
- Migrate `.eslintrc.json` (legacy config) to a new `eslint.config.js` (flat config), which is mandatory as of ESLint 9 (flat config is the default; legacy `.eslintrc*` is no longer picked up automatically).
- Replace `eslint-plugin-import` (2.x, no flat-config support) with `eslint-plugin-import-x` (4.17.1, flat-config native, actively maintained fork). This adds `@typescript-eslint/utils` as a transitive peer dependency even though the project has no TypeScript — it's used internally by the plugin only, not a project-facing change.
- Upgrade `prettier` `2.8.8` → `3.9.6`, and its ESLint integration (`eslint-plugin-prettier` `4.2.5` → `5.5.6`, `eslint-config-prettier` `8.10.2` → `10.1.8`).
- Run `npm run format` once, repo-wide, to apply Prettier 3's new default formatting (notably `trailingComma` default changed from `es5` to `all`), and commit that reformat together with the config migration.

Out of scope (deferred to their own sub-projects, listed above):

- Vite, `@vitejs/plugin-react`, `vite-plugin-pwa` version bumps.
- Firebase SDK bump.
- React/react-dom 18→19.
- react-router-dom 6→7.
- The previously-designed [stabilize-core-ui spec](2026-07-27-stabilize-core-ui-design.md) (error boundary, button restyle, delete-list fix, Vitest setup) — paused, not abandoned, to work through this dependency-upgrade decomposition first.

## Design

### New ESLint flat config (`eslint.config.js`)

Replaces `.eslintrc.json`. Composed from, in order:

- `@eslint/js`'s `recommended` config (base JS rules).
- `eslint-plugin-react`'s flat `recommended` config plus its `jsx-runtime` config (the latter disables the need for `react/react-in-jsx-scope`, replacing the current manual override `"react/react-in-jsx-scope": "off"`).
- `eslint-plugin-react-hooks`'s flat `recommended` config.
- `eslint-plugin-jsx-a11y`'s flat `recommended` config.
- `eslint-plugin-import-x`'s flat `recommended` config.
- `eslint-config-prettier` (flat-compatible) last, to disable any stylistic rules that would conflict with Prettier-driven formatting.
- A final overrides block preserving the two remaining project-specific rule choices: `"prettier/prettier": "warn"` (via `eslint-plugin-prettier`) and `"react/prop-types": "warn"`.
- `globals` package supplies the browser global variables that used to come from `.eslintrc.json`'s `"env": { "browser": true }` key (flat config has no `env` key — globals must be listed explicitly per config block).
- `parserOptions`/`ecmaVersion`/`sourceType`/JSX support carried over as-is (flat config expresses these under each config object's `languageOptions`).

### Prettier upgrade

- Bump `prettier` to `3.9.6`. No changes to `.prettierrc`-equivalent settings are planned (project currently has no explicit Prettier config file — it relies on defaults plus whatever `eslint-plugin-prettier` enforces), so the only behavior change comes from Prettier 3's new defaults.
- After the version bump, run `npm run format` once across the whole repo and commit the resulting reformat in the same change as the config migration (not split across multiple commits), so `git blame` and review both see "tooling migration" as a single unit rather than a mechanical reformat sitting awkwardly next to unrelated history.

### `package.json` / CI

- Scripts (`lint`, `lint:fix`, `format`) keep their current names and behavior — only underlying tool versions and the config file format change.
- `.github/workflows/deploy.yml` needs no changes; it invokes `npm run lint`, which continues to work unchanged.

## Error handling

Not applicable in the runtime sense — this is a dev-tooling change with no user-facing error paths. The relevant "error handling" is at migration time: if `eslint-plugin-import-x`'s flat recommended config flags real pre-existing import issues that airbnb's config didn't catch (or vice versa — rules airbnb enforced that the new config doesn't), those differences get resolved during implementation by either fixing the code or explicitly deciding to relax a rule, not silently suppressing lint output.

## Verification

- `npm run lint` completes and reports zero errors (warnings are acceptable if pre-existing and reviewed).
- `npm run build` still succeeds (confirms the new ESLint version/config doesn't somehow break the Vite build — it shouldn't, since ESLint isn't part of the Vite build pipeline here, but this project's CI runs lint and build back-to-back, so both must pass).
- The repo-wide `npm run format` diff is reviewed before committing, to catch anything unexpected beyond the anticipated `trailingComma` mechanical change.
- No automated tests exist for lint configuration itself (and none are proposed here — this sub-project is about tooling, not app code, so it's out of scope for the Vitest setup planned separately in the stabilize-core-ui spec).
