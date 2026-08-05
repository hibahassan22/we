import { useEffect, useMemo, useRef } from "react";
import {
  subscribeTripChat,
  subscribeTripChatPairs,
  subscribeDriverSaleChat,
} from "../lib/chatRealtime.js";
import { getPusher, buildTripChannelName, TRIP_CHAT_EVENT } from "../lib/pusherClient.js";
import { normalizeChatMessage } from "../lib/chatRealtime.js";

function useStableCallbackRef(callback) {
  const ref = useRef(callback);
  ref.current = callback;
  return ref;
}

/**
 * Realtime listener for trip chat
 * Channel: trip.{trip_id}.{min_user_id}.{max_user_id}
 *
 * @param {string|number} tripId
 * @param {function} onMessage
 * @param {boolean} enabled
 * @param {{ userA?: string, userB?: string, pairs?: Array<{userA:string,userB:string}> }} participants
 */
export function useTripChatRealtime(tripId, onMessage, enabled = true, participants = null) {
  const handlerRef = useStableCallbackRef(onMessage);
  const userA = participants?.userA ?? "";
  const userB = participants?.userB ?? "";
  const pairsKey = useMemo(() => {
    const pairs = Array.isArray(participants?.pairs) ? participants.pairs : [];
    return pairs
      .map((p) => `${String(p?.userA ?? "")}|${String(p?.userB ?? "")}`)
      .filter((s) => s !== "|")
      .sort()
      .join(",");
  }, [participants]);

  useEffect(() => {
    if (!enabled || !tripId) return undefined;

    const pairs = Array.isArray(participants?.pairs) ? participants.pairs : [];
    if (pairs.length > 0) {
      return subscribeTripChatPairs(tripId, pairs, (msg) => handlerRef.current?.(msg));
    }
    if (userA && userB) {
      return subscribeTripChat(tripId, userA, userB, (msg) => handlerRef.current?.(msg));
    }
    return undefined;
  }, [tripId, enabled, handlerRef, userA, userB, pairsKey]);
}

/**
 * Realtime updates for trip list rows.
 * @param {Array<{ tripId: string, userA?: string, userB?: string }>} entries
 */
export function useTripChatListRealtime(entries, onMessage, enabled = true) {
  const handlerRef = useStableCallbackRef(onMessage);
  const channelsKey = useMemo(() => {
    const list = Array.isArray(entries) ? entries : [];
    return list
      .map((e) => {
        const name = buildTripChannelName(e?.tripId, e?.userA, e?.userB);
        return name || "";
      })
      .filter(Boolean)
      .sort()
      .join(",");
  }, [entries]);

  useEffect(() => {
    if (!enabled || !channelsKey) return undefined;
    const pusher = getPusher();
    const names = channelsKey.split(",");
    const cleanups = names.map((channelName) => {
      const channel = pusher.subscribe(channelName);
      const tripId = channelName.split(".")[1];
      const handler = (data) => {
        const msg = normalizeChatMessage(data);
        handlerRef.current?.(msg ?? data, tripId);
      };
      channel.bind(TRIP_CHAT_EVENT, handler);
      return () => {
        channel.unbind(TRIP_CHAT_EVENT, handler);
      };
    });
    return () => cleanups.forEach((fn) => fn());
  }, [channelsKey, enabled, handlerRef]);
}

/** Realtime listener for driver ↔ sale chat (driver-sale.{sorted_ids}) */
export function useDriverSaleChatRealtime(senderId, receiverId, onMessage, enabled = true) {
  const handlerRef = useStableCallbackRef(onMessage);

  useEffect(() => {
    if (!enabled || !senderId || !receiverId) return undefined;
    return subscribeDriverSaleChat(senderId, receiverId, (msg) => handlerRef.current?.(msg));
  }, [senderId, receiverId, enabled, handlerRef]);
}
