import Pusher from "pusher-js";
import { stripChatUserPrefix } from "./chatIdentity.js";

const PUSHER_KEY = import.meta.env.VITE_PUSHER_APP_KEY || "c06bd8ecf9bbd62e3963";
const PUSHER_CLUSTER = import.meta.env.VITE_PUSHER_CLUSTER || "ap1";

let pusherInstance = null;

/** Singleton Pusher client for the dashboard */
export function getPusher() {
  if (!pusherInstance) {
    pusherInstance = new Pusher(PUSHER_KEY, {
      cluster: PUSHER_CLUSTER,
    });
  }
  return pusherInstance;
}

function sortParticipantIds(userIdA, userIdB) {
  const a = stripChatUserPrefix(userIdA);
  const b = stripChatUserPrefix(userIdB);
  if (!a || !b) return null;
  return [a, b].sort();
}

/**
 * قناة شات الرحلة: trip.{trip_id}.{ids[0]}.{ids[1]} (IDs مرتبة أبجدياً)
 * مثال: trip.331.abcldpjemg00.pmutIUFWxbWMhnekgPWju9LjPtz1
 */
export function buildTripChannelName(tripId, userIdA, userIdB) {
  const tid = String(tripId ?? "").trim();
  const sorted = sortParticipantIds(userIdA, userIdB);
  if (tid && sorted) {
    return `trip.${tid}.${sorted[0]}.${sorted[1]}`;
  }
  if (tid) return `trip.${tid}`;
  return "";
}

/** كل القنوات الفريدة من رسائل رحلة */
export function buildTripChannelNamesFromMessages(tripId, messages = []) {
  const tid = String(tripId ?? "").trim();
  if (!tid) return [];
  const set = new Set();
  for (const m of messages) {
    const s = String(m?.sender_id ?? "").trim();
    const r = String(m?.receiver_id ?? "").trim();
    if (s && r) set.add(buildTripChannelName(tid, s, r));
  }
  return [...set];
}

/**
 * driver-sale.{ids[0]}.{ids[1]} — IDs مرتبة أبجدياً
 */
export function buildDriverSaleChannelName(senderId, receiverId) {
  const sorted = sortParticipantIds(senderId, receiverId);
  if (!sorted) return "";
  return `driver-sale.${sorted[0]}.${sorted[1]}`;
}

/** أحداث الرسائل الجديدة */
export const TRIP_CHAT_EVENT = "trip.message.sent";
export const DRIVER_SALE_CHAT_EVENT = "driver.sale.message.sent";

/** أحداث قراءة الرسائل (نفس القناة) */
export const TRIP_CHAT_READ_EVENT = "trip.messages.read";
export const DRIVER_SALE_CHAT_READ_EVENT = "driver.sale.messages.read";
