import { getIdToken } from "./authService.js";

const API_BASE = "/api";

async function authHeaders() {
  const token = await getIdToken();
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function parseList(json) {
  if (Array.isArray(json)) return json;
  if (json?.status === true && Array.isArray(json.data)) return json.data;
  return json?.data ?? [];
}

function parseMoney(value) {
  if (value == null || value === "") return 0;
  const n = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

function normalizeTripId(value) {
  return String(value ?? "").trim().replace(/^#+/, "");
}

/** DD-MM-YYYY → YYYY-MM-DD للعرض والفلترة */
function parseTripDate(value) {
  const s = String(value ?? "").trim();
  if (!s) return "";
  const dmy = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (dmy) {
    const [, day, month, year] = dmy;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return s;
}

/** تحويل صف تقرير المدفوعات لشكل رحلة يفهمه tripFinancials */
export function normalizeDriverPaymentsReportTrip(row) {
  if (!row || typeof row !== "object") return null;
  const tripId = normalizeTripId(row.trip_id ?? row.id ?? row.tripId);
  const total = parseMoney(row.total_price ?? row.trip_price ?? row.total ?? row.price);
  const paid = parseMoney(row.paid ?? row.amount_paid ?? row.paid_amount);
  const remaining = parseMoney(row.remaining ?? row.remaining_amount) || Math.max(0, total - paid);
  const commission = parseMoney(row.commission ?? row.our_commission ?? row.commission_amount);
  const paymentsCount = Number(row.payments_count ?? row.payment_count ?? row.paymentsCount ?? 0) || 0;
  const tripDate = parseTripDate(row.trip_date ?? row.date ?? row.start_date);

  return {
    id: tripId,
    trip_id: tripId,
    trip_status: row.trip_status ?? row.status,
    status: row.status ?? row.trip_status,
    total_price: total,
    amount_paid: paid,
    paid_amount: paid,
    remaining_amount: remaining,
    our_commission: commission,
    commission_amount: commission,
    payments_count: paymentsCount,
    start_date: tripDate || row.created_at,
    date_from: tripDate,
    trip_date: tripDate || row.trip_date,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** GET /api/drivers/{driverId}/payments-report — زي Postman (بدون body) */
export async function fetchDriverPaymentsReport(driverId) {
  const id = String(driverId ?? "").trim();
  if (!id) throw new Error("معرّف السائق غير صالح");

  const res = await fetch(
    `${API_BASE}/drivers/${encodeURIComponent(id)}/payments-report`,
    { headers: await authHeaders() },
  );
  const json = await res.json().catch(() => ({}));

  if (!res.ok) {
    const msg = json?.message ?? json?.error ?? `فشل تحميل التفاصيل المالية (${res.status})`;
    throw new Error(msg);
  }

  const trips = parseList(json)
    .map(normalizeDriverPaymentsReportTrip)
    .filter(Boolean);

  return {
    trips,
    pagination: json?.pagination ?? null,
    raw: json,
  };
}
