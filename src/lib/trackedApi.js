import {
  fetchTrackingActor,
  applyTrackingActorToFormData,
  appendApiActorToFormData,
  applyTrackingActorToPayload,
  withApiActorPayload,
} from "./assignmentContext.js";

export { withApiActorPayload };

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** إلحاق sale_id / account_id كـ query string (لـ DELETE أو POST بدون جسم) */
export function appendTrackingQueryToUrl(url, tracking) {
  if (!tracking?.sales_id && !tracking?.account_id) return url;
  const qs = new URLSearchParams();
  if (tracking.sales_id) {
    qs.set("sales_id", tracking.sales_id);
    qs.set("sale_id", tracking.sale_id);
  }
  if (tracking.account_id) qs.set("account_id", tracking.account_id);
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}${qs.toString()}`;
}

/**
 * يجهّز طلب mutation بحقول التتبع sale_id / account_id
 * لظهورها في activity logs.
 */
export async function prepareTrackedMutation(url, options = {}, overrides = {}) {
  const method = String(options.method ?? "GET").toUpperCase();
  if (!MUTATING.has(method)) {
    return { url, options, tracking: null };
  }

  const tracking = await fetchTrackingActor(overrides);
  let nextUrl = url;
  const nextOptions = { ...options };

  if (nextOptions.body instanceof FormData) {
    applyTrackingActorToFormData(nextOptions.body, tracking);
    appendApiActorToFormData(nextOptions.body, null, tracking);
  } else if (typeof nextOptions.body === "string" && nextOptions.body.trim()) {
    try {
      const parsed = JSON.parse(nextOptions.body);
      nextOptions.body = JSON.stringify(applyTrackingActorToPayload(parsed, tracking));
    } catch {
      /* جسم غير JSON */
    }
  } else {
    nextUrl = appendTrackingQueryToUrl(url, tracking);
  }

  return { url: nextUrl, options: nextOptions, tracking };
}

/** fetch مع تتبع تلقائي للطلبات المُعدِّلة */
export async function trackedFetch(url, options = {}, overrides = {}) {
  const prepared = await prepareTrackedMutation(url, options, overrides);
  return fetch(prepared.url, prepared.options);
}

/** دمج headers + تتبع — للخدمات اللي عندها requestJson مركزي */
export async function trackedRequestJson(url, options = {}, overrides = {}) {
  return prepareTrackedMutation(url, options, overrides);
}
