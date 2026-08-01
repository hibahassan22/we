import { normalizeRefundMethodApi } from "../lib/refundMethods.js";
import { getCurrentSale } from "./authService.js";

const BASE = "https://drivo1.elmoroj.com/api";

function getRefundActorId() {
  const sale = getCurrentSale();
  const id = sale?.id ?? sale?.sale_id;
  if (id == null || id === "") {
    throw new Error("يجب تسجيل الدخول لإرسال طلب الاسترداد");
  }
  return String(id).trim();
}

function asList(json) {
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.data)) return json.data;
  return [];
}

export async function fetchAllRefunds() {
  const res = await fetch(`${BASE}/all-refunds`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  return asList(json);
}

/** GET /refund/drivers — طلبات استرداد معتمدة (مع بيانات السائق عند another_driver) */
export async function fetchApprovedRefundDrivers(signal) {
  const res = await fetch(`${BASE}/refund/drivers`, {
    headers: { Accept: "application/json" },
    signal,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || `فشل تحميل الاستردادات المعتمدة (${res.status})`);
  }
  return asList(json).map((row) => {
    const driver = row.driver ?? {};
    const name = [driver.name, driver.last_name].filter(Boolean).join(" ").trim();
    return {
      requestId: row.request_id ?? row.id,
      tripId: row.trip_id ?? row.tripId,
      driverId: row.driver_id ?? driver.id,
      driverName: name || driver.name || "—",
      driverPhone: driver.phone ?? "",
      refundAmount: Number(row.refund_amount ?? 0) || 0,
      refundMethod: row.refund_method ?? "",
      raw: row,
    };
  });
}

/** POST /refund/process — إرسال معالجة الاسترداد لمركز الموافقات */
export async function processRefund({
  trip_id,
  tripId,
  refund_method,
  refundMethod,
  refund_amount,
  refundAmount,
  notes,
}) {
  const tid = trip_id ?? tripId;
  const method = normalizeRefundMethodApi(refund_method ?? refundMethod);
  const amount = Number(refund_amount ?? refundAmount);
  const sales_id = getRefundActorId();

  if (tid == null || tid === "") throw new Error("معرّف الرحلة مطلوب");
  if (!method) throw new Error("اختر طريقة الاسترداد");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("أدخل مبلغ الاسترداد");

  const res = await fetch(`${BASE}/refund/process`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      trip_id: Number(tid) || tid,
      sales_id,
      refund_method: method,
      refund_amount: amount,
      notes: String(notes ?? "").trim(),
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json.message
      ?? (json.errors ? Object.values(json.errors).flat().join(" — ") : `HTTP ${res.status}`);
    throw new Error(msg);
  }
  return json;
}

/** طلب استرداد لرحلة محددة من قائمة all-refunds */
export async function fetchRefundByTripId(tripId) {
  const list = await fetchAllRefunds();
  const id = String(tripId ?? "");
  return list.find((item) => String(item.tripId ?? item.tripNumber ?? "") === id) ?? null;
}

/** POST /trip-refund/request — إنشاء طلب استرداد (قديم) */
export async function createTripRefundRequest(payload) {
  const res = await fetch(`${BASE}/trip-refund/request`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      trip_id: Number(payload.tripId),
      driver_id: String(payload.driverId ?? ""),
      refund_reason: String(payload.refundReason ?? payload.notes ?? "").trim(),
      proposed_refund_amount: Number(payload.proposedRefundAmount),
      refund_method: normalizeRefundMethodApi(payload.refundMethod ?? ""),
      bank_transfer_details: String(payload.bankTransferDetails ?? payload.notes ?? "").trim(),
      notes: String(payload.notes ?? payload.refundReason ?? "").trim(),
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json.message
      ?? (json.errors ? Object.values(json.errors).flat().join(" — ") : `HTTP ${res.status}`);
    throw new Error(msg);
  }
  return json;
}

/** PUT /trip-refund/handle/{tripId} — رفض أو معالجة قديمة */
export async function handleTripRefund(tripId, { confirmedRefundAmount, status, refundMethod }) {
  const body = {
    confirmed_refund_amount: Number(confirmedRefundAmount),
    status,
  };
  if (refundMethod) body.refund_method = normalizeRefundMethodApi(refundMethod);

  const res = await fetch(`${BASE}/trip-refund/handle/${tripId}`, {
    method: "PUT",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message ?? `HTTP ${res.status}`);
  }
  return res.json();
}
