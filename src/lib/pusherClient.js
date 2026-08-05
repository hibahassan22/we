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
 * مثال: trip.331.abcldpjemg00.pmutIUFWxbWMhnekgPWju9LjPtz1
 * المعرّفات بدون بادئة user_، مرتّبة أبجدياً
 */
export function buildTripChannelName(tripId, userIdA, userIdB) {
  const tid = String(tripId ?? "").trim();
  const a = toTripChannelUserId(userIdA);
  const b = toTripChannelUserId(userIdB);
  if (!tid || !a || !b) return "";
  const [min, max] = [a, b].sort();
  return `trip.${tid}.${min}.${max}`;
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
