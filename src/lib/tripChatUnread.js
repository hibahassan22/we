/** تتبع قراءة محادثات الرحلات محليًا (الـ API لا يعيد is_read دائمًا) */

const STORAGE_KEY = "drivo_trip_chat_seen";
const CHANGE_EVENT = "drivo-trip-chat-unread-change";

function readStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeStore(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function tripThreadSeenKey(tripId, driverKey) {
  return `${String(tripId)}:${String(driverKey)}`;
}

export function getTripThreadSeenAt(tripId, driverKey) {
  const store = readStore();
  const raw = store[tripThreadSeenKey(tripId, driverKey)];
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** تعليم محادثة سائق على رحلة كمقروءة حتى آخر رسالة */
export function markTripThreadRead(tripId, driverKey, until = Date.now()) {
  if (!tripId || !driverKey) return;
  const store = readStore();
  const key = tripThreadSeenKey(tripId, driverKey);
  const next = new Date(until).getTime();
  if (!Number.isFinite(next)) return;
  const prev = store[key] ? new Date(store[key]).getTime() : 0;
  if (Number.isFinite(prev) && next <= prev) return;
  store[key] = new Date(next).toISOString();
  writeStore(store);
}

export function subscribeTripChatUnread(listener) {
  const handler = () => listener?.();
  window.addEventListener(CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

/**
 * يحسب غير المقروء لكل سائق على الرحلة
 * - لو المحادثة اتفتحت قبل كده: رسائل السائق بعد آخر مشاهدة
 * - لو أول مرة: غير مقروء فقط لو آخر رسالة من السائق (متردش عليه)
 */
export function computeTripUnreadByDriver(messages = [], threads = [], {
  tripId,
  myId = "",
} = {}) {
  const mine = String(myId || "");
  const threadAliases = new Map();

  threads.forEach((t) => {
    const key = String(t.key);
    threadAliases.set(key, key);
    if (t.partnerId) threadAliases.set(String(t.partnerId), key);
    if (t.driver?.id) threadAliases.set(String(t.driver.id), key);
  });

  const byThread = new Map();
  threads.forEach((t) => {
    byThread.set(String(t.key), []);
  });

  (Array.isArray(messages) ? messages : []).forEach((m) => {
    const sender = String(m?.sender_id ?? "");
    const receiver = String(m?.receiver_id ?? "");
    const threadKey = threadAliases.get(sender) || threadAliases.get(receiver);
    if (!threadKey) return;
    const list = byThread.get(threadKey) || [];
    list.push(m);
    byThread.set(threadKey, list);
  });

  const counts = new Map();
  threads.forEach((t) => counts.set(String(t.key), 0));

  byThread.forEach((list, threadKey) => {
    const sorted = [...list].sort(
      (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0),
    );
    const seenAt = getTripThreadSeenAt(tripId, threadKey);
    const aliases = new Set([threadKey]);
    const thread = threads.find((t) => String(t.key) === String(threadKey));
    if (thread?.partnerId) aliases.add(String(thread.partnerId));
    if (thread?.driver?.id) aliases.add(String(thread.driver.id));

    const isFromDriver = (m) => {
      const sender = String(m?.sender_id ?? "");
      if (!sender || (mine && sender === mine)) return false;
      return aliases.has(sender);
    };

    if (seenAt <= 0) {
      // أول فتح: لو آخر رسالة من السائق نحسب الرسائل المتتالية من نهايته
      let n = 0;
      for (let i = sorted.length - 1; i >= 0; i -= 1) {
        if (!isFromDriver(sorted[i])) break;
        n += 1;
      }
      counts.set(threadKey, n);
      return;
    }

    let n = 0;
    sorted.forEach((m) => {
      if (!isFromDriver(m)) return;
      const created = m?.created_at ? new Date(m.created_at).getTime() : 0;
      if (created > seenAt) n += 1;
    });
    counts.set(threadKey, n);
  });

  let unreadMessages = 0;
  let unreadDrivers = 0;
  counts.forEach((n) => {
    unreadMessages += n;
    if (n > 0) unreadDrivers += 1;
  });

  return {
    byDriver: counts,
    unreadMessages,
    unreadDrivers,
  };
}
