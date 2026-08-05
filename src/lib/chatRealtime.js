import {
  getPusher,
  buildTripChannelName,
  buildDriverSaleChannelName,
  TRIP_CHAT_EVENT,
  DRIVER_SALE_CHAT_EVENT,
} from "./pusherClient.js";
import { normalizeTripChatApiId } from "./chatIdentity.js";

/** Normalize API / Pusher payload into a consistent message shape */
export function normalizeChatMessage(payload) {
  if (!payload || typeof payload !== "object") return null;
  const attachments = payload.attachments ?? payload.attachment ?? [];
  return {
    id: payload.id,
    trip_id: payload.trip_id ?? payload.tripId ?? null,
    sender_id: normalizeTripChatApiId(payload.sender_id ?? payload.senderId ?? ""),
    receiver_id: normalizeTripChatApiId(payload.receiver_id ?? payload.receiverId ?? ""),
    type: payload.type ?? "message",
    message: payload.message ?? "",
    attachments: Array.isArray(attachments) ? attachments : (attachments ? [attachments] : []),
    created_at: payload.created_at ?? payload.createdAt ?? new Date().toISOString(),
    updated_at: payload.updated_at ?? payload.updatedAt ?? null,
    is_read: payload.is_read ?? payload.read ?? false,
    read_at: payload.read_at ?? payload.readAt ?? null,
    is_delivered: payload.is_delivered ?? payload.delivered ?? false,
    delivered_at: payload.delivered_at ?? payload.deliveredAt ?? null,
    amount: payload.amount ?? payload.payment_amount ?? null,
  };
}

/** Append a message without duplicates (matched by id) */
export function appendUniqueMessage(messages, incoming) {
  const msg = normalizeChatMessage(incoming);
  if (!msg) return messages;
  const list = Array.isArray(messages) ? messages : [];
  if (msg.id != null && list.some((m) => String(m.id) === String(msg.id))) {
    return list;
  }
  return [...list, msg].sort(
    (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0),
  );
}

function bindChannelEvent(channelName, eventName, onMessage) {
  if (!channelName) return () => {};
  const pusher = getPusher();
  const channel = pusher.subscribe(channelName);

  const handler = (data) => {
    const msg = normalizeChatMessage(data);
    if (msg) onMessage?.(msg);
  };

  channel.bind(eventName, handler);

  return () => {
    channel.unbind(eventName, handler);
  };
}

/**
 * Subscribe to trip chat realtime updates.
 * Channel: trip.{trip_id}.{min_user_id}.{max_user_id}
 * Event: trip.message.sent
 */
export function subscribeTripChat(tripId, userIdA, userIdB, onMessage) {
  const channelName = buildTripChannelName(tripId, userIdA, userIdB);
  if (!channelName) return () => {};
  return bindChannelEvent(channelName, TRIP_CHAT_EVENT, onMessage);
}

/** اشتراك بعدة أزواج على نفس الرحلة */
export function subscribeTripChatPairs(tripId, pairs, onMessage) {
  const list = Array.isArray(pairs) ? pairs : [];
  const names = new Set();
  list.forEach((pair) => {
    const a = pair?.userA ?? pair?.[0];
    const b = pair?.userB ?? pair?.[1];
    const name = buildTripChannelName(tripId, a, b);
    if (name) names.add(name);
  });
  const cleanups = [...names].map((channelName) => (
    bindChannelEvent(channelName, TRIP_CHAT_EVENT, onMessage)
  ));
  return () => cleanups.forEach((fn) => fn());
}

/**
 * Subscribe to driver ↔ sale chat realtime updates.
 * Channel: driver-sale.{sorted_ids} — Event: driver.sale.message.sent
 */
export function subscribeDriverSaleChat(senderId, receiverId, onMessage) {
  if (!senderId || !receiverId) return () => {};
  return bindChannelEvent(
    buildDriverSaleChannelName(senderId, receiverId),
    DRIVER_SALE_CHAT_EVENT,
    onMessage,
  );
}
