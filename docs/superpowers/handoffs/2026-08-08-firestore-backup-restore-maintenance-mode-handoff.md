# Handoff: Firestore backup/restore safety net and maintenance mode (PR #179)

Date: 2026-08-08

## State

PR [#179](https://github.com/miroberes/conakupitV2/pull/179) is open (branch
`docs/firestore-backup-restore-maintenance-mode-design`), pushed, **not
merged**. Built via `superpowers:subagent-driven-development` from
`docs/superpowers/plans/2026-08-08-firestore-backup-restore-and-maintenance-mode.md`,
itself written from
`docs/superpowers/specs/2026-08-08-firestore-backup-restore-and-maintenance-mode-design.md`.

All 7 plan tasks implemented and reviewed clean:
- Task 1 needed one small fix round (`parseRestoreArgs` wasn't rejecting
  extra trailing CLI args — fixed, re-reviewed clean).
- The final whole-branch review caught one real bug and it's already fixed
  on the branch: `restore-firestore.mjs`'s `buildWriteOps` was running
  *after* the destructive wipe, so a structurally-valid-but-corrupt
  snapshot could empty production before failing to replay it. Moved to
  run before the wipe (commit `a6090ab`) — now a bad snapshot aborts
  before anything destructive happens.

687/687 tests passing, lint clean, build clean, as of the last commit on
the branch.

## What this PR is (and isn't)

Safety net for an upcoming, **separate** nickname-migration feature (follow-up
to issue #178 — "user email addresses are disclosed to other list members")
that will touch real production data in `conakupit-v2`. **This PR is not the
migration itself.**

Three pieces:
- `npm run backup:firestore` (`scripts/backup-firestore.mjs`) — snapshots all
  Firestore data (`users`, `lists`+`items`+`notes`, `catalogItems`,
  `catalogCategories`) to a timestamped JSON file.
- `npm run restore:firestore -- <file> --yes conakupit-v2`
  (`scripts/restore-firestore.mjs`) — wipes and replays a snapshot back in
  exactly (not a merge). Gated behind explicit `--yes conakupit-v2`
  confirmation args; all validation happens before any destructive call.
- `maintenanceMode` flag (`src/configuration/configuration.js`, default
  `false`) — flip to `true` + push to take the whole app offline behind a
  new `MaintenancePage` (no routes, no login, nothing else mounts) during a
  migration window.

Confirmed in conversation: both scripts are **schema-agnostic** — generic
recursive Timestamp/JSON round-tripping, no hardcoded field names — so they
will keep working correctly on post-nickname-migration data without any
changes needed. A pre-migration snapshot, if restored later, correctly
brings back the pre-migration shape (that's the intended rollback
behavior, not a bug).

## Next steps, in order

1. **Human: review and merge PR #179.** Standing rule — I don't merge PRs
   myself.
2. **Human: manually rehearse the scripts against real `conakupit-v2`**
   before trusting them for the actual migration — run `backup:firestore`,
   then `restore:firestore` with that same snapshot (restoring into an
   otherwise-unchanged state), spot-check documents across all four
   collections. Requires `gcloud auth application-default login` — can't be
   done by an agent. **Do this with `maintenanceMode: true` deployed even
   though it's "just a rehearsal"** — the restore genuinely wipes
   production for however long the wipe+replay takes, regardless of
   whether the end state matches the start. Called out in the plan's
   "Manual follow-up" section.
3. **Not started: the nickname migration itself.** Once 1–2 are done, this
   is the next feature — issue #178 follow-up. Will need its own
   `superpowers:brainstorming` → spec → plan cycle, using this PR's tooling
   as its safety net.

## Deferred/parked findings from the final review (not blocking, not fixed)

Worth a look if this tooling gets reused for a future migration or the
nickname migration surfaces a related edge case:
- `firestoreSnapshot.mjs`: Timestamp round-trip is millisecond-precision,
  not nanosecond-exact (harmless for this app's data).
- `restore-firestore.mjs`: wipe-then-replay is non-atomic but idempotent to
  re-run with the same snapshot if interrupted mid-way — not documented in
  the script's own header comment.
- `fromPlainJSON`: would misinterpret a user-authored string that exactly
  matches ISO-timestamp format (`YYYY-MM-DDTHH:MM:SS.sssZ`) as a Timestamp
  on restore — vanishingly unlikely given this app's actual data (item
  text, notes, emails), but a silent type change if it ever happened.
- `gatherDeleteRefs` uses `.get()` rather than admin-SDK `listDocuments()`
  — could in theory miss a "phantom" parent doc that only holds a
  subcollection with no fields of its own. Unlikely given `deleteList`'s
  existing delete ordering (notes → items → list), but `listDocuments()`
  would be more thorough for a script whose contract is "wipe everything."

## Standing constraints for this repo (from memory, still apply)

- Never commit to `main` directly.
- Never merge PRs myself.
- Every PR bumps `package.json` version (already done on this branch:
  `0.22.39` → `0.22.40`).
- Every feature needs tests.
- One-time migration scripts aren't auto-merged without asking — n/a here,
  `backup-firestore.mjs`/`restore-firestore.mjs` are lasting ops tooling,
  not one-shot scripts.
