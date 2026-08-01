import { getCurrentSale } from "../services/authService.js";

/** كل المعرفات المحتملة لموظف/مبيعات في شات الرحلة */
export function collectStaffChatIds({ sale = null, fallbackId = "" } = {}) {
  const ids = new Set();
  const add = (value) => {
    const s = String(value ?? "").trim();
    if (s) ids.add(s);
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
    if (preferred != null && String(preferred).trim()) return String(preferred).trim();
  }
  return String(fallbackUserId ?? "").trim();
}

export function isStaffChatId(id, staffIds) {
  const s = String(id ?? "").trim();
  if (!s) return false;
  return staffIds.has(s);
}
