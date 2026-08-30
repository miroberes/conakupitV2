// Normalizes an email address into the key used to address invites and list
// sends. Must stay in lockstep with the rules' `request.auth.token.email.lower()`
// (Firebase Auth tokens carry no surrounding whitespace, so the rules need no
// trim). Do not diacritic-fold — email local-parts are case/whitespace
// normalized only.
export function normalizeEmailKey(email) {
  return email.trim().toLowerCase();
}
