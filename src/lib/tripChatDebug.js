/** تشخيص شات الرحلات — فعّال فقط مع VITE_TRIP_CHAT_DEBUG=1 */
const ENABLED = import.meta.env.VITE_TRIP_CHAT_DEBUG === "true";

export function logTripChat(stage, payload = {}) {
  if (!ENABLED) return;
  const line = `[trip-chat] ${stage}`;
  if (typeof console.groupCollapsed === "function") {
    console.groupCollapsed(line);
    console.log(payload);
    console.groupEnd();
  } else {
    console.log(line, payload);
  }
}

export function normalizeTripId(tripId) {
  return String(tripId ?? "").trim();
}
