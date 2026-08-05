import Pusher from "pusher-js";
import { normalizeTripChatApiId, toTripChannelUserId } from "./chatIdentity.js";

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

/**
 * trip.{trip_id}.{min_user_id}.{max_user_id}
 * مطابق لكود الموبايل (Dart): IDs خام بدون user_ ثم sort أبجدي
 *
 * مثال:
 *   id1 = "abcldpjemg00"
 *   id2 = "pmutIUFWxbWMhnekgPWju9LjPtz1"
 *   → trip.331.abcldpjemg00.pmutIUFWxbWMhnekgPWju9LjPtz1
 */
export function buildTripChannelName(tripId, userIdA, userIdB) {
  const tid = String(tripId ?? "").trim();
  // 1) IDs الحقيقية بدون أي Prefix
  const id1 = toTripChannelUserId(userIdA);
  const id2 = toTripChannelUserId(userIdB);
  if (!tid || !id1 || !id2) return "";
  // 2) ترتيب أبجدي
  const ids = [id1, id2].sort();
  // 3) اسم القناة
  return `trip.${tid}.${ids[0]}.${ids[1]}`;
}

/**
 * driver-sale.{sorted_sender_receiver_ids}
 * IDs are sorted ascending alphabetically before building the channel name.
 */
export function buildDriverSaleChannelName(senderId, receiverId) {
  const [a, b] = [
    normalizeTripChatApiId(senderId),
    normalizeTripChatApiId(receiverId),
  ].sort();
  if (!a || !b) return "";
  return `driver-sale.${a}.${b}`;
}

export const TRIP_CHAT_EVENT = "trip.message.sent";
export const DRIVER_SALE_CHAT_EVENT = "driver.sale.message.sent";
