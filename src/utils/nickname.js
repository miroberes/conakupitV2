export const NICKNAME_MIN_LENGTH = 2;
export const NICKNAME_MAX_LENGTH = 20;

export function isValidNickname(nickname) {
  if (typeof nickname !== "string") return false;
  if (
    nickname.length < NICKNAME_MIN_LENGTH ||
    nickname.length > NICKNAME_MAX_LENGTH
  ) {
    return false;
  }
  if (nickname.trim() !== nickname) return false;
  return /^[\p{L}\p{N} ]+$/u.test(nickname);
}

export function normalizeNicknameKey(nickname) {
  return nickname
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ");
}
