import { fetchTripById, fetchTripWithoutDriverById } from "./tripService.js";
import { normalizeMediaUrl } from "../lib/driverMedia.js";
import {
  buildPaymentDetailRows,
  PAYMENT_TRANSFER_LABELS,
  resolvePaymentDriver,
  resolvePaymentCreatedBy,
  resolvePaymentApprovedBy,
  PaymentDetailLine,
} from "../lib/paymentRequestDisplay.jsx";

const API_BASE = "/api";

function parseList(json) {
  if (Array.isArray(json)) return json;
  return json?.data ?? [];
}

/** GET /api/trip/payment-requests — طلبات تقديم دفعات جديدة */
export async function fetchPaymentRequests({ status } = {}) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);

  const qs = params.toString();
  const url = `${API_BASE}/trip/payment-requests${qs ? `?${qs}` : ""}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`فشل تحميل طلبات الدفعات (${res.status})`);
  return parseList(await res.json());
}

/** GET /api/trip/payment-requests?status=approved — الدفعات المعتمدة للحسابات */
export async function fetchApprovedPayments() {
  return fetchPaymentRequests({ status: "approved" });
}

export function normalizeApprovedPayment(item, lookups = null) {
  const { driverId, driverName } = resolvePaymentDriver(item, lookups);
  const transferMethodKey = String(item.transfer_method ?? "").toLowerCase();
  const transferImageRaw = item.transfer_image ?? item.transfer_image_url ?? "";

  return {
    id: item.id,
    tripId: item.trip_id,
    driverId,
    driverName,
    senderName: item.sender_name ?? "",
    receiverName: item.receiver_name ?? item.cash_recipient_name ?? "",
    amount: Number(item.paid_amount ?? item.amount_paid ?? 0),
    fromAccount: item.from_account ?? item.account_number ?? "",
    toAccount: item.to_account ?? item.recipient_account ?? "",
    receiverAccountNumber: item.receiver_account_number ?? "",
    transferMethod: item.transfer_method ?? "",
    transferMethodLabel:
      PAYMENT_TRANSFER_LABELS[transferMethodKey] ?? item.transfer_method ?? "",
    receiverType: item.receiver_type ?? "",
    paymentType: item.payment_type ?? "",
    tripEditRequestId: item.trip_edit_request_id ?? null,
    bankId: item.bank_id ?? null,
    bankName: item.bank_name ?? "",
    nextPaymentDate: item.next_payment_date ?? "",
    nextPaymentAmount: item.next_payment_amount ?? "",
    isSettlement: item.is_settlement,
    transferImage: transferImageRaw ? normalizeMediaUrl(transferImageRaw) : "",
    paymentDate: item.payment_date ?? "",
    notes: item.notes ?? "",
    status: item.status ?? "approved",
    createdAt: item.created_at ?? "",
    approvedAt: item.approved_at ?? item.updated_at ?? "",
    createdByName: resolvePaymentCreatedBy(item, lookups) ?? "",
    approvedByName: resolvePaymentApprovedBy(item) ?? "",
    detailRows: buildPaymentDetailRows(item, lookups),
    raw: item,
  };
}

/** سائق الرحلة المسند — لموافقة طلب الدفعة */
export async function resolveDriverIdForTrip(tripId) {
  const tid = String(tripId ?? "").trim();
  if (!tid) return null;

  const pickDriverId = (trip) => {
    if (!trip) return null;
    const id = trip.driver_id ?? trip.driver?.id;
    if (id == null || id === "") return null;
    return String(id);
  };

  try {
    const fromWithout = pickDriverId(await fetchTripWithoutDriverById(tid));
    if (fromWithout) return fromWithout;
  } catch {
    /* try regular trip */
  }

  try {
    return pickDriverId(await fetchTripById(tid));
  } catch {
    return null;
  }
}

/** POST /api/trip/payment/approve/{id} */
export async function approvePaymentRequest(id, { driver_id, driverId } = {}) {
  const resolvedDriver = driver_id ?? driverId;
  const fd = new FormData();
  if (resolvedDriver != null && resolvedDriver !== "") {
    fd.append("driver_id", String(resolvedDriver));
  }

  const res = await fetch(`${API_BASE}/trip/payment/approve/${id}`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: fd,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message ?? json?.error ?? `فشل الموافقة (${res.status})`);
  }
  return json;
}

/** POST /api/trip/payment/reject/{id} */
export async function rejectPaymentRequest(id) {
  const res = await fetch(`${API_BASE}/trip/payment/reject/${id}`, {
    method: "POST",
    headers: { Accept: "application/json" },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message ?? json?.error ?? `فشل الرفض (${res.status})`);
  }
  return json;
}
