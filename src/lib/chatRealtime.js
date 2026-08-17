import {
  getPusher,
  buildTripChannelName,
  buildDriverSaleChannelName,
  TRIP_CHAT_EVENT,
  DRIVER_SALE_CHAT_EVENT,
  TRIP_CHAT_READ_EVENT,
  DRIVER_SALE_CHAT_READ_EVENT,
} from "./pusherClient.js";
import { stripChatUserPrefix } from "./chatIdentity.js";

/** Normalize API / Pusher message payload */
export function normalizeChatMessage(payload) {
  if (!payload || typeof payload !== "object") return null;
  // تجاهل أحداث القراءة اللي بتتجاب بالغلط على نفس الـ bind
  if (
    payload.message == null
    && payload.attachments == null
    && (payload.is_read === true || payload.is_read === 1 || payload.isRead === true)
    && payload.id == null
  ) {
    return null;
  }

  const attachments = payload.attachments ?? payload.attachment ?? [];
  return {
    id: payload.id,
    trip_id: payload.trip_id ?? payload.tripId ?? null,
    sender_id: stripChatUserPrefix(payload.sender_id ?? payload.senderId ?? ""),
    receiver_id: stripChatUserPrefix(payload.receiver_id ?? payload.receiverId ?? ""),
    type: payload.type ?? "message",
    message: payload.message ?? "",
    amount: payload.amount ?? payload.payment_amount ?? null,
    attachments: Array.isArray(attachments) ? attachments : (attachments ? [attachments] : []),
    is_read: payload.is_read ?? payload.isRead ?? null,
    read_at: payload.read_at ?? payload.readAt ?? null,
    delivered_at: payload.delivered_at ?? payload.deliveredAt ?? null,
    created_at: payload.created_at ?? payload.createdAt ?? new Date().toISOString(),
    updated_at: payload.updated_at ?? payload.updatedAt ?? null,
  };
}

/** Payload لـ trip.messages.read / driver.sale.messages.read */
export function normalizeReadReceipt(payload) {
  if (!payload || typeof payload !== "object") return null;
  const sender_id = stripChatUserPrefix(payload.sender_id ?? payload.senderId ?? "");
  const receiver_id = stripChatUserPrefix(payload.receiver_id ?? payload.receiverId ?? "");
  if (!sender_id || !receiver_id) return null;
  return {
    trip_id: payload.trip_id ?? payload.tripId ?? null,
    sender_id,
    receiver_id,
    is_read: payload.is_read ?? payload.isRead ?? true,
    read_at: payload.read_at ?? payload.readAt ?? new Date().toISOString(),
  };
}

/**
 * علّم الرسائل المقروءة: الرسائل من sender_id → receiver_id
 * (اللي الطرف التاني قرأها)
 */
export function applyReadReceiptToMessages(messages, receipt) {
  const r = normalizeReadReceipt(receipt);
  if (!r) return messages;
  const isRead = r.is_read !== false && r.is_read !== 0 && r.is_read !== "0";
  if (!isRead) return messages;
  const list = Array.isArray(messages) ? messages : [];
  let changed = false;
  const next = list.map((m) => {
    const s = stripChatUserPrefix(m?.sender_id);
    const recv = stripChatUserPrefix(m?.receiver_id);
    if (s === r.sender_id && recv === r.receiver_id) {
      changed = true;
      return {
        ...m,
        is_read: true,
        read_at: r.read_at,
      };
    }
    return m;
  });
  return changed ? next : list;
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

function bindChannelEvent(channelName, eventName, handler) {
  if (!channelName || !eventName || !handler) return () => {};
  const pusher = getPusher();
  const channel = pusher.subscribe(channelName);
  channel.bind(eventName, handler);
  return () => {
    channel.unbind(eventName, handler);
  };
}

function bindChatChannel(channelName, {
  messageEvent,
  readEvent,
  onMessage,
  onRead,
} = {}) {
  if (!channelName) return () => {};
  const cleanups = [];

  if (onMessage && messageEvent) {
    cleanups.push(
      bindChannelEvent(channelName, messageEvent, (data) => {
        const msg = normalizeChatMessage(data);
        if (msg) onMessage(msg);
      }),
    );
  }

  if (onRead && readEvent) {
    cleanups.push(
      bindChannelEvent(channelName, readEvent, (data) => {
        const receipt = normalizeReadReceipt(data);
        if (receipt) onRead(receipt);
      }),
    );
  }

  return () => cleanups.forEach((fn) => fn());
}

/**
 * شات الرحلات
 * Channel: trip.{trip_id}.{ids[0]}.{ids[1]}
 * Events: trip.message.sent | trip.messages.read
 */
export function subscribeTripChat(tripId, onMessage, userIdA, userIdB, { onRead } = {}) {
  if (!tripId) return () => {};
  const channelName = buildTripChannelName(tripId, userIdA, userIdB);
  if (!channelName) return () => {};
  return bindChatChannel(channelName, {
    messageEvent: TRIP_CHAT_EVENT,
    readEvent: TRIP_CHAT_READ_EVENT,
    onMessage,
    onRead,
  });
}

/** اشتراك بعدة قنوات لنفس الرحلة أو لقائمة المحادثات */
export function subscribeTripChatChannels(channelNames, onMessage, { onRead } = {}) {
  const names = [...new Set((Array.isArray(channelNames) ? channelNames : []).filter(Boolean))];
  if (!names.length) return () => {};
  const cleanups = names.map((name) =>
    bindChatChannel(name, {
      messageEvent: TRIP_CHAT_EVENT,
      readEvent: TRIP_CHAT_READ_EVENT,
      onMessage,
      onRead,
    }),
  );
  return () => cleanups.forEach((fn) => fn());
}

/**
 * شات السائق والمبيعات
 * Channel: driver-sale.{ids[0]}.{ids[1]}
 * Events: driver.sale.message.sent | driver.sale.messages.read
 */
export function subscribeDriverSaleChat(senderId, receiverId, onMessage, { onRead } = {}) {
  if (!senderId || !receiverId) return () => {};
  const channelName = buildDriverSaleChannelName(senderId, receiverId);
  if (!channelName) return () => {};
  return bindChatChannel(channelName, {
    messageEvent: DRIVER_SALE_CHAT_EVENT,
    readEvent: DRIVER_SALE_CHAT_READ_EVENT,
    onMessage,
    onRead,
  });
}
