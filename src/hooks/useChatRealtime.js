import { useEffect, useMemo, useRef } from "react";
import { subscribeTripChatChannels, subscribeDriverSaleChat } from "../lib/chatRealtime.js";
import {
  buildTripChannelName,
  buildTripChannelNamesFromMessages,
  TRIP_CHAT_EVENT,
  TRIP_CHAT_READ_EVENT,
  getPusher,
} from "../lib/pusherClient.js";
import { normalizeChatMessage, normalizeReadReceipt } from "../lib/chatRealtime.js";

function useStableCallbackRef(callback) {
  const ref = useRef(callback);
  ref.current = callback;
  return ref;
}

/**
 * Realtime لمحادثة رحلة — قناة trip.{tripId}.{min}.{max}
 * Events: trip.message.sent + trip.messages.read
 */
export function useTripChatRealtime(
  tripId,
  onMessage,
  enabled = true,
  { participantA = "", participantB = "", messages = [], onRead } = {},
) {
  const handlerRef = useStableCallbackRef(onMessage);
  const readRef = useStableCallbackRef(onRead);

  const channelNames = useMemo(() => {
    const fromMsgs = buildTripChannelNamesFromMessages(tripId, messages);
    if (fromMsgs.length) return fromMsgs;
    const a = String(participantA ?? "").trim();
    const b = String(participantB ?? "").trim();
    const single = buildTripChannelName(tripId, a, b);
    return single ? [single] : [];
  }, [tripId, participantA, participantB, messages]);

  const channelsKey = channelNames.slice().sort().join("|");

  useEffect(() => {
    if (!enabled || !channelsKey) return undefined;
    return subscribeTripChatChannels(
      channelsKey.split("|"),
      (msg) => handlerRef.current?.(msg),
      { onRead: (receipt) => readRef.current?.(receipt) },
    );
  }, [channelsKey, enabled, handlerRef, readRef]);
}

/** Realtime لقائمة المحادثات — قناة لكل زوج مرسل/مستقبل */
export function useTripChatListRealtime(listRows, onMessage, enabled = true, { onRead } = {}) {
  const handlerRef = useStableCallbackRef(onMessage);
  const readRef = useStableCallbackRef(onRead);

  const channelsKey = useMemo(() => {
    const set = new Set();
    for (const row of Array.isArray(listRows) ? listRows : []) {
      const tid = row?.tripId;
      const lm = row?.lastMessage;
      const s = String(lm?.sender_id ?? "").trim();
      const r = String(lm?.receiver_id ?? "").trim();
      if (tid && s && r) set.add(buildTripChannelName(tid, s, r));
    }
    return [...set].sort().join("|");
  }, [listRows]);

  useEffect(() => {
    if (!enabled || !channelsKey) return undefined;
    const names = channelsKey.split("|").filter(Boolean);
    return subscribeTripChatChannels(
      names,
      (data) => handlerRef.current?.(data),
      { onRead: (receipt) => readRef.current?.(receipt) },
    );
  }, [channelsKey, enabled, handlerRef, readRef]);
}

/** @deprecated استخدم useTripChatListRealtime مع صفوف القائمة */
export function useTripChatListRealtimeByTripIds(tripIds, onMessage, enabled = true) {
  const handlerRef = useStableCallbackRef(onMessage);
  const idsKey = useMemo(
    () => [...new Set((Array.isArray(tripIds) ? tripIds : []).map(String).filter(Boolean))].sort().join(","),
    [tripIds],
  );

  useEffect(() => {
    if (!enabled || !idsKey) return undefined;
    const pusher = getPusher();
    const ids = idsKey.split(",");
    const cleanups = ids.map((tripId) => {
      const channelName = buildTripChannelName(tripId);
      const channel = pusher.subscribe(channelName);
      const onMsg = (data) => handlerRef.current?.(normalizeChatMessage(data) ?? data, tripId);
      const onRead = (data) => handlerRef.current?.(normalizeReadReceipt(data) ?? data, tripId);
      channel.bind(TRIP_CHAT_EVENT, onMsg);
      channel.bind(TRIP_CHAT_READ_EVENT, onRead);
      return () => {
        channel.unbind(TRIP_CHAT_EVENT, onMsg);
        channel.unbind(TRIP_CHAT_READ_EVENT, onRead);
      };
    });
    return () => cleanups.forEach((fn) => fn());
  }, [idsKey, enabled, handlerRef]);
}

/**
 * Realtime لشات السائق ↔ المبيعات
 * Channel: driver-sale.{ids[0]}.{ids[1]}
 * Events: driver.sale.message.sent + driver.sale.messages.read
 */
export function useDriverSaleChatRealtime(
  senderId,
  receiverId,
  onMessage,
  enabled = true,
  { onRead } = {},
) {
  const handlerRef = useStableCallbackRef(onMessage);
  const readRef = useStableCallbackRef(onRead);

  useEffect(() => {
    if (!enabled || !senderId || !receiverId) return undefined;
    return subscribeDriverSaleChat(
      senderId,
      receiverId,
      (msg) => handlerRef.current?.(msg),
      { onRead: (receipt) => readRef.current?.(receipt) },
    );
  }, [senderId, receiverId, enabled, handlerRef, readRef]);
}
