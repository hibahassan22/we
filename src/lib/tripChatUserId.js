/** معرّفات شات الرحلة مثل user_2 / user_5 */

export function normalizeTripChatUserId(id) {
  return String(id ?? "").trim();
}

/** يستخرج الرقم من user_5 → 5 */
export function numericIdFromTripChatUserId(chatUserId) {
  const s = normalizeTripChatUserId(chatUserId);
  const prefixed = s.match(/^user_(\d+)$/i);
  if (prefixed) return prefixed[1];
  if (/^\d+$/.test(s)) return s;
  return "";
}

export function userPrefixedChatId(numericId) {
  const n = String(numericId ?? "").trim();
  if (!n) return "";
  return `user_${n}`;
}

/** يربط user_{id} و id بنفس الاسم في خريطة الأسماء */
export function mapChatUserAliases(map, numericId, displayName) {
  const name = String(displayName ?? "").trim();
  const n = String(numericId ?? "").trim();
  if (!name || !n) return;
  map.set(n, name);
  map.set(userPrefixedChatId(n), name);
}
