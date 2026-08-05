import { getCurrentSale } from "../services/authService.js";

/** يزيل بادئة user_ — المعرّفات تُستخدم/تُرسل كما في قاعدة البيانات بدون Prefix */
export function stripTripChatUserPrefix(id) {
  const s = String(id ?? "").trim();
  if (!s) return "";
  return s.replace(/^user_/i, "");
}

/** ID خام للشات: بدون user_ أو أي تعديل آخر */
export function normalizeTripChatApiId(id) {
  return stripTripChatUserPrefix(id);
}

/** كل المعرفات المحتملة لموظف/مبيعات في شات الرحلة */
export function collectStaffChatIds({ sale = null, fallbackId = "" } = {}) {
  const ids = new Set();
  const add = (value) => {
    const s = String(value ?? "").trim();
    if (!s) return;
    ids.add(s);
    const stripped = stripTripChatUserPrefix(s);
    if (stripped && stripped !== s) ids.add(stripped);
  };

  add(fallbackId);
  const s = sale ?? getCurrentSale();
  if (s) {
    add(s.id);
    add(s.user_id);
    add(s.firebase_uid);
    add(s.uid);
    add(s.chat_user_id);
    add(s.sender_id);
  }
  return ids;
}

/** المعرّف المفضل لـ sender_id عند POST /trip-chat/send */
export function getTripChatSenderId({ sale = null, fallbackUserId = "" } = {}) {
  const s = sale ?? getCurrentSale();
  if (s) {
    const preferred = s.firebase_uid ?? s.user_id ?? s.uid ?? s.chat_user_id ?? s.id;
    if (preferred != null && String(preferred).trim()) {
      return normalizeTripChatApiId(preferred);
    }
  }
  return normalizeTripChatApiId(fallbackUserId);
}

export function isStaffChatId(id, staffIds) {
  const s = String(id ?? "").trim();
  if (!s) return false;
  if (staffIds.has(s)) return true;
  const stripped = stripTripChatUserPrefix(s);
  return Boolean(stripped && staffIds.has(stripped));
}
