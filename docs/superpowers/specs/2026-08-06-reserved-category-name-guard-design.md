# Reserved category name guard — design

Issue: [#139](https://github.com/miroberes/conakupitV2/issues/139)

## Problem

`resolveOwnCategoryId` / `resolveCategoryId` in `src/contexts/CatalogContext.jsx` never
special-case the pseudo-group label "Nezaradené" (`t("catalog.uncategorized")`). It's a
display-only label computed on the fly in `groupListItemsByCategory.js` for items with no
`categoryId` — not a real category document. If a user types "Nezaradené" into any
category-name entry point, a real catalog category with that exact name gets created,
producing two visually-identical "Nezaradené" groups in the item list.

The existing name-collision check (matching a typed name against a user's own categories,
`CatalogContext.jsx:139` and `:156`) only does `.trim().toLowerCase()` — it doesn't account
for diacritic drift either, so `"Ovocie"` and `"ovocie"` collide correctly today only because
they differ solely in case, not accents. A name typed without diacritics (`"nezaradene"`)
would slip past a naive case/whitespace-only reserved check.

The app is bilingual (Slovak default, English opt-in via `src/i18n.js`, user-switchable per
browser via `localStorage`), and category documents are shared Firestore documents, not
scoped per user language. So the reserved list must include both locales' translations of
`catalog.uncategorized` ("Nezaradené" and "Uncategorized"), independent of the current user's
active UI language.

`renameCategory` (`CatalogContext.jsx:225`) is a separate code path that doesn't go through
`resolveOwnCategoryId`/`resolveCategoryId` — it can rename an existing category to
"Nezaradené" today and must get the same guard.

## Normalization strategy

```js
const normalizeForComparison = (s) =>
  s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
```

Unicode NFD decomposition splits an accented letter into its base letter plus a combining
diacritical mark; stripping the combining-marks range collapses casing, whitespace, and any
diacritic variation (missing accents, or the wrong accent on the same base letter) to the same
comparison key. Verified: `"Čimčarára"`, `"cimcarara"`, `"CIMCARARA"`, `"  Čimčarára  "`, and
`"Ćimčarára"` (wrong diacritic) all normalize to `"cimcarara"`.

**Known limitation** (acceptable for this issue's scope, noted as a code comment): this does
not catch cross-script homoglyphs (e.g. Cyrillic look-alike letters substituted for Latin
ones — different codepoints, not diacritics) or a handful of non-decomposable Latin-extended
letters (`ø`, `đ`, `ß`, `ł`) not present in either reserved string. Full homoglyph detection is
a security-hardening concern, not something a typical user hits by accident typing Slovak or
English text, so it's out of scope here.

## Changes

### `src/contexts/CatalogContext.jsx`

1. Import `sk` and `en` locale JSON (same files `src/i18n.js` already loads) and build a
   module-level constant:

   ```js
   const RESERVED_CATEGORY_NAMES = new Set(
     [sk["catalog.uncategorized"], en["catalog.uncategorized"]].map(
       normalizeForComparison,
     ),
   );
   ```

   Built from the raw locale resources directly, not `i18next`/`t()`, so the check doesn't
   depend on which language the current user has active.

2. Add a guard, using the already-in-scope `t` from `useTranslation()`:

   ```js
   const assertNotReserved = (name) => {
     if (RESERVED_CATEGORY_NAMES.has(normalizeForComparison(name))) {
       throw new Error(
         t("catalog.reservedCategoryName", { name: name.trim() }),
       );
     }
   };
   ```

3. Call `assertNotReserved(categoryName)` at the top of the `try` block in
   `resolveOwnCategoryId`, `resolveCategoryId`, and `renameCategory` (for `renameCategory`,
   guard on `newName`). Each already has a `catch (err) { setCatalogError(err.message); }`
   (or `return false` for `renameCategory`), matching the existing `categoryNotEmpty` pattern
   at line 244 — no new UI plumbing needed.

4. Replace the `.trim().toLowerCase()` comparisons at lines 139 and 156 with
   `normalizeForComparison`, so accent-only drift no longer creates duplicate user categories
   either.

### `src/locales/sk.json` / `src/locales/en.json`

New key:

- sk: `"catalog.reservedCategoryName": "Názov \"{{name}}\" je vyhradený systémom"`
- en: `"catalog.reservedCategoryName": "\"{{name}}\" is a reserved name"`

### Version bump

Per project convention, bump `package.json` version in the same PR as the change.

## Testing

Unit tests in `CatalogContext.test.jsx`:

- `resolveOwnCategoryId`, `resolveCategoryId`, and `renameCategory` each reject: `"Nezaradené"`,
  `"nezaradene"` (no diacritics), `"  NEZARADENÉ  "` (case + whitespace), `"Uncategorized"`,
  and `"uncategorized"` (cross-locale, regardless of active `i18next` language in the test) —
  each sets `catalogError` to the new message and does not call the underlying service
  create/rename function.
- Existing category creation/resolution/rename for non-reserved names is unaffected (e.g.
  `"Ovocie"` still creates/resolves normally).
- The upgraded dedup match: creating `"ovocie"` when `"Ovocie"` already exists resolves to the
  existing category's id rather than creating a duplicate.

No new component-level tests are needed — the three known entry points
(`AssignItemCategoryModal`, the category-header add-item form, `MoveItemCategoryForm`) and
`CatalogManageModal`'s rename flow all route through these three `CatalogContext` functions,
so context-level coverage is sufficient per the issue's own reasoning for guarding at the
resolution point rather than per-caller.
