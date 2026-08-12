# Share-list self-invite guard

Date: 2026-08-12

## Context

`ShareListModal` invites a member by email; `ListsContext.shareList` resolves that email to a uid via `findUserByEmail` and adds it to the list's `sharedWith`/`members`. There is no check preventing the list owner from typing their own email. Nothing breaks — the owner already has full access to their own list regardless of `sharedWith` — but the owner ends up listed under "Shared with:" in their own modal, which is confusing. This gap predates the nickname-adoption feature (traced to commit `8866add`) and is unrelated to it.

Rules-level enforcement was considered and rejected: it's not a permission bypass (the owner already has unrestricted access to their own list), so adding a rules-level carve-out would only add complexity to `lists/{listId}`'s update rule for a cosmetic issue. Client-side only.

## Scope

In scope:
- A guard in `ListsContext.shareList` rejecting a self-invite with a translated error, using the same error surface (`listsError`) the existing "user not found" case already uses.
- New i18n key in both `sk.json`/`en.json`.
- A test pinning the guard.

Out of scope:
- Firestore rules changes.
- Removing an existing self-share entry if one somehow already exists (none do today — the guard only prevents new self-invites going forward).

## Design

In `src/contexts/ListsContext.jsx`, `shareList` gains one check between the existing "not found" check and the service call:

```js
const shareList = async (listId, email) => {
  const invitee = await findUserByEmail(email);
  if (!invitee) {
    setListsError(t("share.userNotFound"));
    return;
  }
  if (invitee.uid === user.uid) {
    setListsError(t("share.cannotShareWithSelf"));
    return;
  }
  await serviceShareList(listId, invitee.uid);
};
```

New i18n keys:
- `sk.json`: `"share.cannotShareWithSelf": "Zoznam nemôžete zdieľať sami so sebou."`
- `en.json`: `"share.cannotShareWithSelf": "You can't share a list with yourself."`

No UI component changes — `ShareListModal` already renders `listsError` inline via the existing `ErrorText` styled component, the same path the "user not found" error already takes.

## Testing

- `ListsContext.test.jsx`: a new test asserting `shareList` sets the translated self-share error and never calls the underlying service (`serviceShareList`) when the invited email resolves to the current user's own uid. The existing "not found" test is unaffected (added below the existing check, not replacing it).
- `locales.test.js` (existing, unmodified) enforces `sk.json`/`en.json` key parity — will catch a mismatched key addition.

## Rollout

Normal PR: lint + build on CI, no rules change, no deploy-order concerns. Per standing project practice, every PR bumps `package.json`'s version — include a patch bump here too, regardless of how small the change is.

## Addendum: gate/maintenance page font fix

Bundled into this same branch/PR at the user's request, unrelated to the self-invite guard above but small enough not to warrant a separate spec cycle.

### Bug

`NicknameGatePage.jsx` and `MaintenancePage.jsx` both bypass `Layout` entirely (the same "nothing else mounts" pattern intentionally used for both — see `App.jsx`), wrapping only their own `ThemeProvider`. `Layout.jsx`'s `GlobalStyle` is what normally sets `body`'s `font-family` to `theme.font.body` (Inter); since `Layout` never mounts for these two pages, that never applies. Each page's `Title` explicitly sets its own `font-family: theme.font.display` (Manrope) so it renders correctly, but nothing else on either page sets a font-family — `Body`, and (on `NicknameGatePage`) `Input`, `Button`, and `ErrorText` (all of which use `font: inherit`) — so they fall back to the browser's default UI font instead of Inter, visibly mismatched from the rest of the app.

### Fix

Add a `font-family: ${(props) => props.theme.font.body};` declaration to each page's outermost `Wrapper` styled component (not to `Body` alone), so it cascades to every descendant the same way `body`'s `font-family` does inside `Layout`. One line per file, no other changes.

### Testing

Both `NicknameGatePage.test.jsx` and `MaintenancePage.test.jsx` gain one test each asserting the `Wrapper` styled-component's template literal contains a `font-family` declaration sourced from `theme.font.body` — following the same source-inspection pattern already used elsewhere in this codebase for CSS assertions jsdom can't verify by computed style (e.g. `ListRow.test.jsx`'s `align-self: stretch` check).
