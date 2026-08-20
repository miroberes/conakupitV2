# Profile page polish: logout shadow + gated delete-account button

## Problem

On `ProfilePage`:
1. The logout button (top card) blends into the page — it needs a bit more visual weight.
2. The "Delete account" button (danger zone) is immediately clickable with no friction, which is riskier than it needs to be for a destructive, irreversible action.

## Change 1 — Logout button shadow

- Add a new theme token `shadowSm` to `src/theme.js`, alongside the existing `shadow` token — one value per light/dark scheme, sized for a subtle hint of lift (not the heavier shadow already used by `Modal`).
- In `ProfilePage.jsx`, wrap the logout `Button` in a small styled `span` (`display: inline-block`, `border-radius: theme.radius.sm`, `box-shadow: theme.shadowSm`) so only this button picks up the shadow. The shared `Button` component (`src/components/ui/Button.jsx`) and every other ghost/warning button elsewhere in the app are untouched.

## Change 2 — Gate the delete-account button behind a password

Current flow in the danger zone's idle state (`!confirmOpen`):
```jsx
<Button visible btnType="warning" clicked={openConfirm}>
  {t("profile.deleteAccountButton")}
</Button>
```

New flow: show the password `Input` (reusing the page's existing `password` state) together with the button in a `ButtonRow`, button disabled until the field is non-empty:
```jsx
<Input
  type="password"
  placeholder={t("profile.passwordConfirmLabel")}
  value={password}
  inputChanged={(e) => setPassword(e.target.value)}
/>
<ButtonRow>
  <Button
    visible
    btnType="warning"
    disabled={password.length === 0}
    clicked={openConfirm}
  >
    {t("profile.deleteAccountButton")}
  </Button>
</ButtonRow>
```

Clicking still calls `openConfirm`, advancing to the existing confirm screen (manifest preview, final password field, confirm/cancel) exactly as today. Because `password` is a single piece of state shared across the whole component, the confirm screen's password field arrives pre-filled with what was just typed — no behavior change needed there, and the user can still edit it before confirming.

The two other danger-zone states (`requestedAt` in-progress, `allDataDeleted`) are unaffected — they already require a password.

## Testing

- Existing unit/component tests for `ProfilePage` (if any) should be checked for the delete-button-disabled assumption and updated if they assert the button is enabled/clickable without a password.
- No e2e coverage change needed unless an existing spec clicks the initial delete button directly without a password — check `e2e/*.spec.js` for this and update the step to type a password first if so.

## Out of scope

- No change to the final confirm/cancel step, in-progress resume, or already-deleted states.
- No change to `Button.jsx` or other pages' buttons.
- No new reusable "password-gated button" component — this is a one-off, localized change.
