// Turns a thrown value into a user-facing (localised) string.
//
// Our own validation failures are already `new Error(t("..."))` — they carry no
// `.code`, so they pass straight through. Firebase rejections carry a `.code`
// (e.g. "permission-denied"); we map the ones a user might actually hit and
// fall back to a generic message so raw text like "Missing or insufficient
// permissions." never reaches the UI.
export function toUserMessage(err, t) {
  if (!err) return t("common.genericError");
  if (!err.code) return err.message || t("common.genericError");
  switch (err.code) {
    case "permission-denied":
      return t("common.permissionDenied");
    case "unavailable":
    case "aborted":
    case "failed-precondition":
    case "deadline-exceeded":
      return t("common.tryAgainSoon");
    default:
      return t("common.genericError");
  }
}
