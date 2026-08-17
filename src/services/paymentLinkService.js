import { getIdToken } from "./authService.js";

const API_BASE = "/api";

function linkFromObject(obj) {
  if (!obj || typeof obj !== "object") return "";
  const direct =
    obj.payment_link
    ?? obj.payment_url
    ?? obj.checkout_url
    ?? obj.link
    ?? obj.url;
  if (direct) return String(direct).trim();
  const text = String(obj.message ?? "");
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  return match ? match[0].replace(/[),.;]+$/, "") : "";
}

/** يستخرج رابط بوابة الدفع من استجابة API أو رسالة شات */
export function extractGatewayLinkFromApiJson(json) {
  if (!json || typeof json !== "object") return "";
  const fromData = linkFromObject(json.data);
  if (fromData) return fromData;
  return linkFromObject(json);
}

async function authJsonHeaders() {
  const token = await getIdToken();
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/**
 * إنشاء رابط دفع Stripe Checkout عبر الخادم المحلي:
 * POST /api/stripe/create-checkout-link
 */
export async function createTripPaymentLink(tripId, { amount, driverId, description } = {}) {
  const tid = String(tripId ?? "").trim();
  if (!tid) throw new Error("معرّف الرحلة غير صالح");

  const res = await fetch(`${API_BASE}/stripe/create-checkout-link`, {
    method: "POST",
    headers: await authJsonHeaders(),
    body: JSON.stringify({
      trip_id: tid,
      amount,
      driver_id: driverId || undefined,
      description: description || undefined,
    }),
  });

  const json = await res.json().catch(() => ({}));
  const link = extractGatewayLinkFromApiJson(json);

  if (!res.ok) {
    throw new Error(
      json?.message
      ?? json?.error
      ?? (res.status === 503
        ? "شغّلي خادم Stripe: npm run dev:admin-api وأضيفي STRIPE_SECRET_KEY في .env"
        : res.status === 500
          ? `خطأ Stripe: ${json?.message ?? "تحققي من المفتاح والعملة والحد الأدنى للمبلغ"}`
          : `فشل إنشاء رابط Stripe (${res.status})`),
    );
  }

  if (!link) {
    throw new Error("Stripe لم يُرجع رابط دفع");
  }

  return { link, raw: json };
}
