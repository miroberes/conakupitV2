# Stabilize core UI: error handling, button styling, delete-list permission bug

Date: 2026-07-27

## Context

Running the app end-to-end against the real `conakupit-v2` Firebase project (logged in as `test@test.test`) surfaced three concrete defects that source-reading alone hadn't fully confirmed:

1. **No error boundary exists anywhere in the app.** A malformed Firebase API key caused an uncaught error that blanked the entire React tree to a plain white page — no fallback UI, no message. Any uncaught error, from any cause, does this.
2. **`Button` (`src/components/ui/Button.jsx`) is effectively unstyled.** Every call site passes a `btnType` prop (`"plain"` or `"warning"`), but the component never reads it, and its styled-component only sets `margin`/`padding`. Screenshots of the login, signup, password-reset, and add-item flows all show bare native browser buttons. This contradicts `CLAUDE.md`'s own rule that styling must source from `theme.js`.
3. **The delete-list button is not gated to the list owner.** `ListOfLists.jsx` shows the delete icon to every member of a shared list, unlike the share icon (correctly gated on `listData.ownerId === user?.uid`). Firestore rules only allow `delete` by the owner, so a non-owner member's delete attempt is rejected server-side — and `listDeleteConfirmedHandler` in `ListEditorPage.jsx` has no try/catch (unlike `handleShare`), so the failure is silent with no user feedback.

Additionally, no test infrastructure exists in the project at all (no runner, no test files, no `test` script) — confirmed via `package.json` and a repo-wide search. This pass adds a minimal test setup scoped to the three fixes above, not a general test-writing initiative.

## Scope

In scope:

- A React error boundary wrapping the whole app.
- A real, theme-sourced restyle of `Button.jsx`.
- Fixing the delete-list button's ownership gating, plus adding error handling to `listDeleteConfirmedHandler` and `handleRemoveShare`.
- A drive-by fix: `ShareListModal`'s `ownerId` prop, currently hardcoded to `user.uid` (the _current_ user) in `ListEditorPage.jsx`, should be the list's actual `ownerId` (`lists?.[sharingListId]?.ownerId`). It's only correct today because the share button is itself gated to owners; this makes it correct by construction instead of by coincidence.
- Setting up Vitest + React Testing Library, and writing tests for exactly the three fixes above.

Out of scope (explicitly deferred, not part of this pass):

- New user-facing features (item quantities/units, categories, etc.).
- Broader test coverage of existing untested logic (`AuthContext`, `ListsContext` CRUD).
- Any error-tracking/logging service integration (e.g. Sentry) — errors are only `console.error`'d.
- Cleaning up the stale RTDB-era leftovers noticed during analysis (`database.rules.json`, `src/configuration/mockData.js`, the unused `mockMode`/`autologin` flags, and the README still describing Realtime Database instead of Firestore). These are real but unrelated to this pass's goal of stabilizing the current UI; worth a separate small cleanup pass.

## Design

### 1. Error boundary

New file `src/components/ErrorBoundary.jsx` — a class component (required for `componentDidCatch`; there is no hooks equivalent in React 18).

- `componentDidCatch(error, info)` logs `error` and `info.componentStack` via `console.error`. No external logging service.
- `getDerivedStateFromError` flips internal state to render the fallback instead of `children`.
- Fallback UI: centered text "Niečo sa pokazilo." plus a button (using the restyled `Button`, `btnType="plain"`) whose click handler calls `window.location.reload()`.
- Wraps the entire tree in `src/main.jsx`, **outside** `AuthProvider`/`ListsProvider`/`BrowserRouter`/`App`, so it catches crashes originating in context initialization too (the exact failure mode that motivated this fix).

### 2. Button restyle

Rewrite `ButtonBasic` in `src/components/ui/Button.jsx` to branch on the existing `btnType` prop (values already in use: `"plain"`, `"warning"` — no call sites change):

- `"plain"`: solid `theme.mainBlue` background, white text, `theme.lightBlue` background on `:hover`.
- `"warning"`: solid `theme.mainYellow` background, `theme.mainDark` text, `opacity: 0.85` on `:hover` (no separate darker-yellow token exists in `theme.js`, and adding one is out of scope).
- Both variants: `border: none`, `border-radius: 4px`, `cursor: pointer`, font inherited (no hardcoded font values), and a `disabled` state styled with `theme.thinGray` background / `theme.hoverGray` text with `cursor: not-allowed`.
- All colors sourced from `theme.js` — no hardcoded hex values in the component, consistent with `Input.jsx`'s existing pattern.

### 3. Delete-list permission fix

- `src/components/lists/ListOfLists.jsx`: wrap the delete `IconButton` in the same condition already used for the share `IconButton`: `listData.ownerId === user?.uid`.
- `src/pages/ListEditorPage.jsx`:
  - `listDeleteConfirmedHandler`: wrap the `await deleteList(deletingListId)` call in try/catch, setting `localError` from `err.message` on failure — mirroring the existing pattern in `handleShare`.
  - `handleRemoveShare`: same try/catch treatment, currently also uncaught.
  - Fix the `ShareListModal` `ownerId` prop to read `lists?.[sharingListId]?.ownerId` instead of `user.uid`.

### 4. Test infrastructure

Add devDependencies: `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`.

- `vite.config.js`: add a `test` block — `environment: 'jsdom'`, `globals: true`, `setupFiles: './src/setupTests.js'`.
- New `src/setupTests.js`, importing `@testing-library/jest-dom` matchers.
- `package.json`: add `"test": "vitest run"` script.

Tests to add (only these — see Out of scope):

- `src/components/ErrorBoundary.test.jsx` — renders a child that throws; asserts the fallback message renders instead of the child, and that clicking the reload button invokes a mocked `window.location.reload`.
- `src/components/ui/Button.test.jsx` — asserts `btnType="plain"` and `btnType="warning"` produce visibly different (theme-sourced) computed styles; asserts `disabled` disables the underlying `<button>`; asserts `visible={false}` renders nothing.
- `src/components/lists/ListOfLists.test.jsx` — mocks `useAuth` (via mocking the `AuthContext` module) to supply a fixed `user`. Renders with a list whose `ownerId !== user.uid` and asserts no delete button is present; renders with `ownerId === user.uid` and asserts it is present.

## Error handling

- Error boundary fallback has no retry-without-reload path — a full reload is the only recovery action, by design (keeps the fix minimal; a more graduated retry mechanism is out of scope).
- The delete-list and remove-share try/catch blocks reuse the existing `localError` state and `ErrorText` rendering already present in `ListEditorPage.jsx` — no new error-display UI needed.

## Verification

- `npm run test` (new script) must pass for the three new test files.
- `npm run lint` must still pass (airbnb + prettier).
- Manual smoke test via the dev server (as done during this analysis): force an error to confirm the boundary catches it, visually confirm button styling, and confirm the delete icon is absent for a non-owner-owned shared list (code-reviewed against the share-button gating it copies; full live verification would need a second shared test account, which is out of scope for this pass to set up).
