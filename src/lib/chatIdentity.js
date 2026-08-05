import { getCurrentSale } from "../services/authService.js";

/** يزيل بادئة user_ — قيم الـ API body تُرسل/تُعرض بدون Prefix */
export function stripTripChatUserPrefix(id) {
  const s = String(id ?? "").trim();
  if (!s) return "";
  return s.replace(/^user_/i, "");
}

/** ID خام للشات (form-data / مقارنة): بدون user_ */
export function normalizeTripChatApiId(id) {
  return stripTripChatUserPrefix(id);
}

/**
 * معرّف لقناة Pusher: دائماً بالشكل user_{id}
 * مثال: 2 → user_2 ، user_5 → user_5
 */
export function toTripChannelUserId(id) {
  const raw = stripTripChatUserPrefix(id);
  if (!raw) return "";
  return `user_${raw}`;
}

/** كل المعرفات المحتملة لموظف/مبيعات في شات الرحلة */
export function collectStaffChatIds({ sale = null, fallbackId = "" } = {}) {
  const ids = new Set();
  const add = (value) => {
    const s = String(value ?? "").trim();
    if (!s) return;
    ids.add(s);
    const stripped = stripTripChatUserPrefix(s);
    if (stripped) {
      ids.add(stripped);
      ids.add(`user_${stripped}`);
    }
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

/** المعرّف المفضل لـ sender_id عند POST /trip-chat/send (بدون user_) */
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
  if (!stripped) return false;
  return staffIds.has(stripped) || staffIds.has(`user_${stripped}`);
}

/** مقارنة معرّفين مع تجاهل اختلاف بادئة user_ */
export function tripChatIdsEqual(a, b) {
  const left = normalizeTripChatApiId(a);
  const right = normalizeTripChatApiId(b);
  return Boolean(left) && left === right;
}
