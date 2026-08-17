import { getCurrentSale } from "../services/authService.js";

/** يشيل بادئة user_ لو موجودة (user_abc4565s → abc4565s) */
export function stripChatUserPrefix(id) {
  return String(id ?? "").trim().replace(/^user_/i, "");
}

/** كل المعرفات المحتملة لموظف/مبيعات في شات الرحلة (للتوافق مع رسائل قديمة فيها user_) */
export function collectStaffChatIds({ sale = null, fallbackId = "" } = {}) {
  const ids = new Set();
  const add = (value) => {
    const s = String(value ?? "").trim();
    if (!s) return;
    ids.add(s);
    const bare = stripChatUserPrefix(s);
    if (bare) {
      ids.add(bare);
      ids.add(`user_${bare}`);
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

/** المعرّف المفضل لـ sender_id عند POST /trip-chat/send — بدون بادئة user_ */
export function getTripChatSenderId({ sale = null, fallbackUserId = "" } = {}) {
  const s = sale ?? getCurrentSale();
  if (s) {
    const preferred =
      s.chat_user_id
      ?? s.id
      ?? s.firebase_uid
      ?? s.user_id
      ?? s.uid;
    if (preferred != null && String(preferred).trim()) {
      return stripChatUserPrefix(preferred);
    }
  }
  return stripChatUserPrefix(fallbackUserId);
}

export function isStaffChatId(id, staffIds) {
  const s = String(id ?? "").trim();
  if (!s || !staffIds) return false;
  if (staffIds.has(s)) return true;
  const bare = stripChatUserPrefix(s);
  return Boolean(bare) && (staffIds.has(bare) || staffIds.has(`user_${bare}`));
}
