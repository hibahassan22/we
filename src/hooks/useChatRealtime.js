import { useEffect, useMemo, useRef } from "react";
import { subscribeTripChat, subscribeDriverSaleChat } from "../lib/chatRealtime.js";
import { getPusher, buildTripChannelName, TRIP_CHAT_EVENT } from "../lib/pusherClient.js";

function useStableCallbackRef(callback) {
  const ref = useRef(callback);
  ref.current = callback;
  return ref;
}

/** Realtime listener for trip chat (trip.{trip_id}) */
export function useTripChatRealtime(tripId, onMessage, enabled = true) {
  const handlerRef = useStableCallbackRef(onMessage);

  useEffect(() => {
    if (!enabled || !tripId) return undefined;
    return subscribeTripChat(tripId, (msg) => handlerRef.current?.(msg));
  }, [tripId, enabled, handlerRef]);
}

/** Realtime updates for multiple trip channels (قائمة المحادثات) */
export function useTripChatListRealtime(tripIds, onMessage, enabled = true) {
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
      const handler = (data) => handlerRef.current?.(data, tripId);
      channel.bind(TRIP_CHAT_EVENT, handler);
      return () => {
        channel.unbind(TRIP_CHAT_EVENT, handler);
      };
    });
    return () => cleanups.forEach((fn) => fn());
  }, [idsKey, enabled, handlerRef]);
}

/** Realtime listener for driver ↔ sale chat (driver-sale.{sorted_ids}) */
export function useDriverSaleChatRealtime(senderId, receiverId, onMessage, enabled = true) {
  const handlerRef = useStableCallbackRef(onMessage);

  useEffect(() => {
    if (!enabled || !senderId || !receiverId) return undefined;
    return subscribeDriverSaleChat(senderId, receiverId, (msg) => handlerRef.current?.(msg));
  }, [senderId, receiverId, enabled, handlerRef]);
}
