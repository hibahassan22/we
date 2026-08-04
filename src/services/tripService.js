import { getIdToken, getSession } from "./authService.js";
import {
  WITHOUT_DRIVER_CHANGE_STATUS_OPTIONS,
  withoutDriverStatusToArabic,
  resolveWithoutDriverEditStatus,
  isTerminatedTripStatusValue,
  isCancelledTripStatusValue,
} from "../lib/tripWithoutStatus.js";

const API_BASE = "/api";

export const TRIP_STATUS_OPTIONS = [
  { value: "معلقة", label: "معلقة" },
  { value: "نشط", label: "نشط" },
  { value: "تمت", label: "تمت" },
  { value: "ملغية", label: "ملغية" },
  { value: "متكنسلة", label: "متكنسلة" },
];

export const KNSL_STATUS_VALUES = new Set([
  "terminated",
  "متكنسلة",
  "كنسل",
  "knsl",
]);

export function isKnslStatusValue(value) {
  return KNSL_STATUS_VALUES.has(value) || isTerminatedTripStatusValue(value);
}

const WITHOUT_DRIVER_STATUS_MAP = {
  on_hold: "معلقة",
  pending: "نشط",
  completed: "تمت",
  cancelled: "ملغية",
  terminated: "متكنسلة",
  offered: "نشط",
  active: "نشط",
  suspended: "معلقة",
  knsl: "متكنسلة",
  cancel: "ملغية",
  progress: "نشط",
  in_progress: "نشط",
  تم: "تمت",
  "قيد التنفيذ": "نشط",
};

function normalizeTripResponse(raw) {
  return raw?.data ?? raw?.trip ?? raw ?? null;
}

function parseTripListResponse(json) {
  if (Array.isArray(json)) return json;
  return json?.data ?? json?.trips ?? json?.value ?? [];
}

export function normalizeWithoutDriverTrip(trip) {
  if (!trip) return trip;
  return {
    ...trip,
    trip_status:
      trip.trip_status
      ?? WITHOUT_DRIVER_STATUS_MAP[trip.status]
      ?? withoutDriverStatusToArabic(trip.status)
      ?? trip.status,
    customer_phone: resolveTripCustomerPhone(trip),
    region: trip.region ?? trip.city,
    _supportsAddPayment: true,
  };
}

/** استخراج قائمة الركاب من بيانات الرحلة */
export function extractTripPassengers(trip) {
  if (!trip) return [];

  const list = [];
  const seen = new Set();

  const add = (p, isMain = false) => {
    if (!p || typeof p !== "object") return;

    let customerId = p.customer_id ?? p.customer?.id ?? null;
    let passengerId = p.passenger_id ?? p.trip_passenger_id ?? null;
    const rawId = p.id ?? null;

    if (rawId != null) {
      if (customerId != null && String(rawId) !== String(customerId)) {
        passengerId = passengerId ?? rawId;
      } else if (customerId == null) {
        // id بدون customer_id = معرّف صف الراكب في الرحلة وليس العميل
        passengerId = passengerId ?? rawId;
      }
    }

    const name = p.full_name ?? p.name ?? p.customer_name;
    const phone = p.phone ?? p.customer_phone ?? p.customer?.phone;

    if (!name && !phone && passengerId == null && customerId == null) return;

    const key = customerId != null
      ? `customer:${customerId}`
      : passengerId != null
        ? `passenger:${passengerId}`
        : `name:${name}:${phone}`;
    if (seen.has(key)) return;
    seen.add(key);

    list.push({
      passengerId,
      customerId,
      name: name ?? "—",
      phone: phone ?? "—",
      nationality: p.nationality,
      gender: p.gender,
      isMain: isMain || Boolean(p.is_main ?? p.isMain),
    });
  };

  const mainPassenger =
    trip.main_passenger
    ?? trip.mainPassenger
    ?? trip["الراكب الاساسى"] ??
    trip["الراكب الأساسي"];

  if (mainPassenger) add(mainPassenger, true);

  const arrays = [
    trip.passengers,
    trip.trip_passengers,
    trip.customers,
    trip.passenger_list,
  ];
  arrays.forEach((arr) => {
    if (Array.isArray(arr)) arr.forEach((p) => add(p));
  });

  if (!list.length && (trip.customer_name || trip.customer_phone || trip.customer_id)) {
    add({
      customer_id: trip.customer_id,
      full_name: trip.customer_name,
      phone: trip.customer_phone,
    }, true);
  }

  return list;
}

function pickPhone(obj) {
  if (!obj || typeof obj !== "object") return null;
  const v =
    obj.phone
    ?? obj.mobile
    ?? obj.customer_phone
    ?? obj.phone_number
    ?? obj.customer?.phone
    ?? obj.customer?.mobile;
  if (v == null || String(v).trim() === "") return null;
  return String(v).trim();
}

/** هاتف العميل / الراكب الأساسي — للقوائم والتفاصيل */
export function resolveTripCustomerPhone(trip) {
  if (!trip) return "—";

  const direct = pickPhone({ phone: trip.customer_phone })
    ?? pickPhone({ phone: trip.client_phone })
    ?? pickPhone({ phone: trip.phone })
    ?? pickPhone(trip.customer);
  if (direct) return direct;

  const main =
    trip.main_passenger
    ?? trip.mainPassenger
    ?? trip["الراكب الاساسى"]
    ?? trip["الراكب الأساسي"]
    ?? trip["الراكب الاساسي"];
  const fromMain = pickPhone(main);
  if (fromMain) return fromMain;

  const passengers = extractTripPassengers(trip);
  const mainRow = passengers.find((p) => p.isMain) ?? passengers[0];
  if (mainRow?.phone && mainRow.phone !== "—") return mainRow.phone;

  return "—";
}

/** اسم ورقم العميل / الراكب الأساسي للرحلة */
export function resolveTripCustomerContact(trip) {
  if (!trip) return { name: "", phone: "", customerId: null };

  const passengers = extractTripPassengers(trip);
  const main = passengers.find((p) => p.isMain) || passengers[0];

  const customerId =
    main?.customerId
    ?? trip.customer_id
    ?? trip.customer?.id
    ?? null;

  let name = main?.name && main.name !== "—" ? String(main.name).trim() : "";
  if (!name) {
    name = String(
      trip.customer_name
      ?? trip.client_name
      ?? trip.customer?.full_name
      ?? trip.customer?.name
      ?? "",
    ).trim();
  }

  let phone = resolveTripCustomerPhone(trip);
  if (phone === "—") phone = "";
  if (!phone && main?.phone && main.phone !== "—") {
    phone = String(main.phone).trim();
  }

  return {
    name,
    phone,
    customerId: customerId != null && customerId !== "" ? String(customerId) : null,
  };
}

/** عمولة الشركة على الرحلة (ما اتفق عليه للرحلة) */
export function resolveTripCommissionAmount(trip) {
  if (!trip) return null;
  const raw =
    trip.our_commission
    ?? trip.commission
    ?? trip.commission_amount
    ?? trip.new_commission;
  if (raw == null || raw === "") return null;
  const n = Number(String(raw).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

/** دمج رحلة معروضة + مسندة لاستكمال العميل والركاب */
export function mergeTripRecordsForReport(withoutTrip, assignedTrip) {
  const a = withoutTrip ?? null;
  const b = assignedTrip ?? null;
  if (!a) return b;
  if (!b) return a;

  const pickArray = (x, y) => (Array.isArray(x) && x.length ? x : y);

  return {
    ...b,
    ...a,
    customer: a.customer ?? b.customer,
    customer_id: a.customer_id ?? b.customer_id,
    customer_name: a.customer_name ?? b.customer_name,
    customer_phone: a.customer_phone ?? b.customer_phone,
    client_name: a.client_name ?? b.client_name,
    client_phone: a.client_phone ?? b.client_phone,
    our_commission: a.our_commission ?? b.our_commission,
    commission: a.commission ?? b.commission,
    commission_amount: a.commission_amount ?? b.commission_amount,
    main_passenger: a.main_passenger ?? b.main_passenger,
    mainPassenger: a.mainPassenger ?? b.mainPassenger,
    "الراكب الاساسى": a["الراكب الاساسى"] ?? b["الراكب الاساسى"],
    "الراكب الأساسي": a["الراكب الأساسي"] ?? b["الراكب الأساسي"],
    trip_passengers: pickArray(a.trip_passengers, b.trip_passengers),
    passengers: pickArray(a.passengers, b.passengers),
    customers: pickArray(a.customers, b.customers),
    payment_history: pickArray(a.payment_history, b.payment_history)
      ?? pickArray(b.payment_history, a.payment_history),
    payments: pickArray(a.payments, b.payments),
    trip_payments: pickArray(a.trip_payments, b.trip_payments),
  };
}

export function normalizeRegularTrip(trip) {
  if (!trip) return trip;
  return { ...trip, _supportsAddPayment: false };
}

function mergeTripLists(primary = [], secondary = []) {
  const map = new Map();
  for (const trip of [...primary, ...secondary]) {
    const id = trip?.id ?? trip?.trip_id;
    if (id == null) continue;
    const key = String(id);
    if (!map.has(key)) map.set(key, trip);
  }
  return [...map.values()];
}

/** رحلة مُسنَدة لسائق — من بيانات الرحلة المحلية */
export function hasAssignedDriver(trip) {
  if (!trip) return false;
  if (trip.driver_id != null && trip.driver_id !== "") return true;
  if (trip.driver?.id || trip.driver?.name) return true;
  return false;
}

/** GET /api/trip/{id}/has-driver — هل الرحلة مُسنَدة لسائق؟ */
export async function fetchTripHasDriver(tripId, signal) {
  if (tripId == null || tripId === "") return false;
  const res = await fetch(`${API_BASE}/trip/${tripId}/has-driver`, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) return false;
  const json = await res.json().catch(() => ({}));
  return Boolean(json?.has_driver ?? json?.data?.has_driver);
}

/** جلب حالة السائق لعدة رحلات بالتوازي */
export async function fetchTripsHasDriverMap(tripIds, signal) {
  const unique = [...new Set(tripIds.map((id) => String(id)).filter(Boolean))];
  if (!unique.length) return {};

  const entries = await Promise.all(
    unique.map(async (id) => {
      try {
        const has = await fetchTripHasDriver(id, signal);
        return [id, has];
      } catch (err) {
        if (err?.name === "AbortError") throw err;
        return [id, false];
      }
    }),
  );
  return Object.fromEntries(entries);
}

function sortTripsByRecent(trips) {
  return [...trips].sort((a, b) => {
    const da = new Date(a?.updated_at ?? a?.created_at ?? 0).getTime();
    const db = new Date(b?.updated_at ?? b?.created_at ?? 0).getTime();
    return db - da;
  });
}

/** سجل الرحلات — GET /api/trips-without-bydriver */
export async function fetchAllTripsForList() {
  const res = await fetch(`${API_BASE}/trips-without-bydriver`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error("فشل تحميل الرحلات");
  const list = parseTripListResponse(await res.json());
  return sortTripsByRecent(list.map(normalizeWithoutDriverTrip));
}

/** الرحلات المعروضة — GET /api/trip-without-drivers */
export async function fetchOfferedTripsList() {
  const res = await fetch(`${API_BASE}/trip-without-drivers`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error("فشل تحميل الرحلات المعروضة");
  return sortTripsByRecent(parseTripListResponse(await res.json()).map(normalizeWithoutDriverTrip));
}

export function formatPaymentError(raw, status) {
  const msg = String(raw ?? "").trim();
  if (msg.includes("No query results") || msg.includes("TripWithoutDriver")) {
    return "هذه الرحلة لا تدعم إضافة دفعة من هنا. اختر رحلة من الرحلات المعروضة.";
  }
  if (msg.includes("Malformed UTF-8")) {
    return "خطأ في ترميز البيانات. حاول مرة أخرى.";
  }
  return msg || `فشل إضافة الدفعة (${status})`;
}

async function paymentRequestHeaders() {
  const session = getSession();
  const token = session?.token ?? session?.sale?.token ?? await getIdToken();
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function buildTripPaymentFormData(payment) {
  const RECEIVER_TYPE_MAP = {
    حسابنا: "company",
    رصيد: "wallet",
    غير: "other",
  };
  const TRANSFER_METHOD_MAP = {
    "تحويل بنكي": "bank_transfer",
    كاش: "cash",
    "بوابة دفع": "payment_gateway",
  };
  const PAYMENT_TYPE_MAP = {
    بعمولة: "broker_commission",
    استرداد: "refund",
  };

  const fd = new FormData();
  const append = (key, val) => {
    if (val != null && val !== "") fd.append(key, String(val));
  };

  const recipientType = payment.recipient_type ?? "";
  const transferMethodAr = payment.transfer_method ?? "";
  const receiverType = payment.receiver_type ?? RECEIVER_TYPE_MAP[recipientType] ?? recipientType;
  const transferMethod = TRANSFER_METHOD_MAP[transferMethodAr] ?? transferMethodAr;
  const paymentDate = payment.payment_date ?? payment.commission_transfer_date;
  const senderName = payment.sender_name ?? payment.custom_sender_name;

  append("paid_amount", payment.paid_amount ?? payment.amount_paid);
  append("receiver_type", receiverType);
  append("next_payment_date", payment.next_payment_date);
  append("next_payment_amount", payment.next_payment_amount);
  fd.append("is_settlement", payment.is_settlement ? "1" : "0");
  append("notes", payment.notes ?? payment.payment_note);

  const finalize = () => {
    const newCommission =
      payment.new_commission ?? payment.our_commission ?? "";
    fd.append("new_commission", String(newCommission));
    fd.append("our_commission", String(newCommission));
    append("total_price", payment.total_price);
    return fd;
  };

  if (receiverType === "company") {
    append("payment_date", paymentDate);
    append("sender_name", senderName);
    append("transfer_method", transferMethod);
    if (transferMethod === "bank_transfer") {
      append("from_account", payment.from_account ?? payment.account_number);
      append("to_account", payment.to_account ?? payment.recipient_account);
      append("bank_id", payment.bank_id);
      append(
        "receiver_account_number",
        payment.receiver_account_number ?? payment.recipient_account ?? payment.to_account,
      );
    } else if (transferMethod === "cash") {
      append(
        "receiver_name",
        payment.receiver_name ?? payment.cash_recipient_name ?? payment.recipient_name,
      );
    }
    if (payment.transfer_image) fd.append("transfer_image", payment.transfer_image);
    return finalize();
  }

  if (receiverType === "wallet") {
    append("sender_name", senderName);
    append("from_account", payment.from_account ?? payment.account_number);
    append("account_number", payment.account_number ?? payment.from_account);
    append(
      "driver_id",
      payment.driver_id ?? payment.sender_driver_id ?? payment.assigned_driver_id,
    );
    const walletBalance =
      payment.wallet_balance ?? payment.driver_balance;
    if (walletBalance != null && walletBalance !== "") {
      append("wallet_balance", walletBalance);
    }
    const bankingStatus =
      payment.banking_status ?? payment.driver_banking_status;
    if (bankingStatus != null && bankingStatus !== "") {
      append("banking_status", bankingStatus);
    }
    return finalize();
  }

  if (receiverType === "other") {
    const paymentType =
      payment.payment_type ??
      PAYMENT_TYPE_MAP[payment.recipient_mode] ??
      payment.recipient_mode;
    append("sender_name", senderName);
    append("payment_type", paymentType);
    append(
      "trip_edit_request_id",
      payment.trip_edit_request_id ?? payment.recipient_driver_id,
    );
    append("receiver_name", payment.receiver_name ?? payment.recipient_name);
    if (payment.transfer_image) fd.append("transfer_image", payment.transfer_image);
    return finalize();
  }

  return finalize();
}

/** POST /trips/{id}/assign-driver-v2 — إسناد سائق + دفعة (كل طرق المستلم) */
export function buildAssignDriverV2FormData(assign) {
  const senderName =
    assign.sender_name ??
    assign.custom_sender_name ??
    (assign.sender_name === "" ? "" : undefined);

  const paymentPayload = {
    recipient_type: assign.recipient_type,
    transfer_method: assign.transfer_method,
    paid_amount: assign.paid_amount ?? assign.amount_paid,
    amount_paid: assign.paid_amount ?? assign.amount_paid,
    commission_transfer_date: assign.commission_transfer_date ?? assign.payment_date,
    payment_date: assign.payment_date ?? assign.commission_transfer_date,
    sender_name: senderName,
    custom_sender_name: assign.custom_sender_name,
    account_number: assign.account_number,
    from_account: assign.from_account ?? assign.account_number,
    to_account: assign.to_account ?? assign.recipient_account,
    recipient_account: assign.recipient_account,
    bank_id: assign.bank_id,
    cash_recipient_name: assign.cash_recipient_name,
    recipient_name: assign.recipient_name,
    receiver_name: assign.receiver_name ?? assign.recipient_name,
    recipient_mode: assign.recipient_mode,
    payment_type: assign.payment_type,
    trip_edit_request_id: assign.trip_edit_request_id ?? assign.recipient_driver_id,
    transfer_image: assign.transfer_image,
    next_payment_date: assign.next_payment_date,
    next_payment_amount: assign.next_payment_amount,
    is_settlement: Boolean(assign.is_settlement),
    notes: assign.notes ?? assign.payment_note,
    our_commission: assign.our_commission,
  };

  const fd = buildTripPaymentFormData(paymentPayload);
  const append = (key, val) => {
    if (val != null && val !== "") fd.append(key, String(val));
  };

  append("driver_id", assign.driver_id);
  append("total_price", assign.total_price);
  append("our_commission", assign.our_commission);
  append("account_id", assign.account_id);

  const walletBalance =
    assign.wallet_balance ?? assign.driver_balance;
  if (walletBalance != null && walletBalance !== "") {
    append("wallet_balance", walletBalance);
  }
  const bankingStatus =
    assign.banking_status ?? assign.driver_banking_status;
  if (bankingStatus != null && bankingStatus !== "") {
    append("banking_status", bankingStatus);
  }

  if (assign.assigned_to != null && assign.assigned_to !== "") {
    append("assigned_to", assign.assigned_to);
  }
  if (assign.sales_id != null && assign.sales_id !== "") {
    append("sales_id", assign.sales_id);
  }
  if (Array.isArray(assign.sales_ids)) {
    assign.sales_ids.forEach((id) => {
      const s = String(id ?? "").trim();
      if (s) fd.append("sales_ids[]", s);
    });
  }

  return fd;
}

/** استجابة إسناد تحتاج موافقة (طلب driver_assignment) */
export function isAssignPendingApprovalResponse(json, { driverIsDebtor = false } = {}) {
  if (!json || typeof json !== "object") return driverIsDebtor;
  if (json.trip_edit_request_id != null || json.request_id != null) return true;
  if (json.trip_edit_request || json.data?.trip_edit_request) return true;
  const reqType = String(json.request_type ?? json.data?.request_type ?? "").toLowerCase();
  if (reqType === "driver_assignment") return true;
  const status = String(json.status ?? json.data?.status ?? "").toLowerCase();
  if (status === "pending" || status === "معلق") return true;
  const msg = String(json.message ?? "").toLowerCase();
  if (
    msg.includes("approval")
    || msg.includes("موافقة")
    || msg.includes("طلب")
    || msg.includes("pending")
  ) {
    return true;
  }
  return driverIsDebtor;
}

export async function assignDriverV2(tripId, assign) {
  const fd = buildAssignDriverV2FormData(assign);
  const headers = await paymentRequestHeaders();
  const id = encodeURIComponent(String(tripId).trim());

  const res = await fetch(`${API_BASE}/trips/${id}/assign-driver-v2`, {
    method: "POST",
    headers,
    body: fd,
    credentials: "same-origin",
  });

  const rawText = await res.text();
  let json = {};
  try {
    json = rawText ? JSON.parse(rawText) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const msg = formatPaymentApiError(json, res.status);
    throw new Error(msg || rawText.slice(0, 280) || `فشل إسناد الرحلة (${res.status})`);
  }
  return json;
}

function formatPaymentApiError(json, status) {
  const detail = json?.message ?? json?.error;
  const errors = json?.errors;
  let extra = "";
  if (errors && typeof errors === "object") {
    extra = Object.values(errors).flat().filter(Boolean).join(" — ");
  }
  return formatPaymentError(extra || detail, status);
}

export async function addTripPayment(tripId, payment) {
  const fd = buildTripPaymentFormData(payment);
  const headers = await paymentRequestHeaders();
  const id = encodeURIComponent(String(tripId).trim());
  const path = `trips/${id}/add-paymenttest`;

  const res = await fetch(`${API_BASE}/${path}`, {
    method: "POST",
    headers,
    body: fd,
    redirect: "manual",
    credentials: "same-origin",
  });

  const rawText = await res.text();
  let json = {};
  try {
    json = rawText ? JSON.parse(rawText) : {};
  } catch {
    json = {};
  }

  if (res.type === "opaqueredirect" || res.status === 301 || res.status === 302 || res.status === 303) {
    throw new Error("انتهت الجلسة أو تم تحويل الطلب — سجّلي الدخول ثم أعيدي المحاولة");
  }

  if (res.status === 405) {
    throw new Error("طريقة الطلب غير صحيحة — يجب إرسال الدفعة بـ POST من زر الحفظ وليس فتح الرابط في المتصفح");
  }

  if (!res.ok) {
    const fromHtml = rawText.includes("Method Not Allowed")
      ? "السيرفر استقبل GET بدل POST — تأكدي من الضغط على «حفظ» داخل النموذج"
      : "";
    const msg = formatPaymentApiError(json, res.status);
    throw new Error(fromHtml || msg || rawText.slice(0, 280) || `فشل إضافة الدفعة (${res.status})`);
  }
  return json;
}

export async function fetchTripById(id) {
  const res = await fetch(`${API_BASE}/trips/${id}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`فشل تحميل الرحلة (${res.status})`);
  return normalizeTripResponse(await res.json());
}

/** جلب رحلة بدون سائق (تفاصيل الرحلة قبل إضافة دفعة عبر add-paymenttest) */
export async function fetchTripWithoutDriverById(id) {
  const res = await fetch(`${API_BASE}/trips-without-driver/${id}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`فشل تحميل الرحلة (${res.status})`);
  return normalizeTripResponse(await res.json());
}

/** يحاول trips-without-driver أولاً ثم trips */
export async function fetchTripDetailsById(id) {
  try {
    const trip = await fetchTripWithoutDriverById(id);
    return { trip, supportsAddPayment: true };
  } catch {
    const trip = await fetchTripById(id);
    return { trip, supportsAddPayment: false };
  }
}

export function buildTerminatedWithoutDriverPayload({
  collectedAmount,
  newCommission,
  action,
  nextPaymentDate,
  nextPaymentAmount,
}) {
  const payload = {
    status: "terminated",
    actual_collected_amount: collectedAmount,
    new_commission: newCommission,
  };
  if (action === "next_payment" && nextPaymentDate) {
    payload.next_payment_date = nextPaymentDate;
    const amt = Number(nextPaymentAmount);
    if (Number.isFinite(amt) && amt > 0) {
      payload.next_payment_amount = amt;
    }
  }
  return payload;
}

function appendTerminatedSettlementFields(fd, opts) {
  const {
    collectedAmount,
    newCommission,
    action,
    nextPaymentDate,
    nextPaymentAmount,
    reason,
  } = opts;
  fd.append("actual_collected_amount", String(collectedAmount ?? ""));
  fd.append("collected_amount", String(collectedAmount ?? ""));
  fd.append("amount_collected", String(collectedAmount ?? ""));
  fd.append("new_commission", String(newCommission ?? ""));
  fd.append("our_commission", String(newCommission ?? ""));
  if (action === "next_payment") {
    if (nextPaymentDate) fd.append("next_payment_date", nextPaymentDate);
    const amt = Number(nextPaymentAmount);
    if (Number.isFinite(amt) && amt > 0) {
      fd.append("next_payment_amount", String(amt));
    }
  }
  if (reason?.trim()) fd.append("cancel_reason", reason.trim());
}

function appendKnslSettlementFields(fd, opts) {
  const {
    collectedAmount,
    newCommission,
    action,
    nextPaymentDate,
    nextPaymentAmount,
    reason,
  } = opts;
  fd.append("collected_amount", String(collectedAmount ?? ""));
  fd.append("amount_collected", String(collectedAmount ?? ""));
  fd.append("new_commission", String(newCommission ?? ""));
  fd.append("our_commission", String(newCommission ?? ""));
  if (action === "next_payment") {
    if (nextPaymentDate) fd.append("next_payment_date", nextPaymentDate);
    const amt = Number(nextPaymentAmount);
    if (Number.isFinite(amt) && amt > 0) {
      fd.append("next_payment_amount", String(amt));
    }
  }
  if (reason?.trim()) fd.append("cancel_reason", reason.trim());
}

/** نفس طريقة التعديل — PUT مع trip_status بالعربي */
export async function updateTripStatus(trip, tripStatus, reason = "", knslExtra = null) {
  const fd = new FormData();
  fd.append("_method", "PUT");
  fd.append("trip_status", tripStatus);

  if (isTerminatedTripStatusValue(tripStatus)) {
    fd.append("status", "terminated");
  } else if (isCancelledTripStatusValue(tripStatus)) {
    fd.append("status", "cancelled");
  }

  if (reason?.trim() && !knslExtra) {
    fd.append("cancel_reason", reason.trim());
  }
  if (knslExtra) {
    if (knslExtra.terminated) {
      appendTerminatedSettlementFields(fd, { ...knslExtra, reason: knslExtra.reason ?? reason });
    } else {
      appendKnslSettlementFields(fd, { ...knslExtra, reason: knslExtra.reason ?? reason });
    }
  }

  const res = await fetch(`${API_BASE}/trips/${trip.id}`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: fd,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      json?.message ||
      json?.error ||
      (typeof json?.errors === "object"
        ? Object.values(json.errors).flat().join(" — ")
        : null) ||
      `خطأ ${res.status}`;
    throw new Error(msg);
  }

  if (isAssignPendingApprovalResponse(json)) {
    return {
      pendingApproval: true,
      message: json?.message,
      tripEditRequestId: json?.trip_edit_request_id ?? json?.request_id,
      ...json,
    };
  }

  return fetchTripById(trip.id);
}

/** حالة متكنسلة مع حقول التسوية */
export async function submitTripKnslStatus(trip, options) {
  const {
    isOfferedTrip,
    collectedAmount,
    newCommission,
    action,
    nextPaymentDate,
    nextPaymentAmount,
    reason,
  } = options;

  if (isOfferedTrip) {
    const payload = buildTerminatedWithoutDriverPayload({
      collectedAmount,
      newCommission,
      action,
      nextPaymentDate,
      nextPaymentAmount,
    });
    if (reason?.trim()) payload.cancel_reason = reason.trim();

    const res = await fetch(`${API_BASE}/TripWithout/${trip.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await parseJsonResponse(res);
    if (!res.ok) {
      const msg =
        json?.message ||
        json?.error ||
        (typeof json?.errors === "object"
          ? Object.values(json.errors).flat().join(" — ")
          : null) ||
        `خطأ ${res.status}`;
      throw new Error(msg);
    }
    const updated = normalizeTripResponse(json);
    let tripRow = updated?.id ? updated : null;
    if (!tripRow) {
      tripRow = await fetchTripWithoutDriverById(trip.id).catch(() => fetchTripById(trip.id));
    }
    return { ...json, trip: normalizeWithoutDriverTrip(tripRow), message: json?.message };
  }

  const tripStatus = "متكنسلة";
  const updated = await updateTripStatus(trip, tripStatus, reason, {
    collectedAmount,
    newCommission,
    action,
    nextPaymentDate,
    nextPaymentAmount,
    walletRefundAmount,
    reason,
    terminated: true,
  });
  return { trip: updated?.trip ?? updated, message: "تم تسجيل حالة متكنسلة" };
}

function toDateInputValue(value) {
  if (value == null || value === "") return "";
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return "";
}

export function buildTripEditForm(trip) {
  if (!trip) {
    return {
      trip_date: "",
      total_price: "",
      trip_status: "",
      amount_paid: "",
      transfer_method: "",
      bank_name: "",
      account_number: "",
      commission_transfer_date: "",
      assisted_by: "",
      cancel_by: "",
      cancel_reason: "",
      cancel_date: "",
      sales_ids: [],
    };
  }

  const salesIds = Array.isArray(trip.sales)
    ? trip.sales.map((s) => String(s.id)).filter(Boolean)
    : [];

  return {
    trip_date: toDateInputValue(trip.trip_date),
    total_price: trip.total_price ?? "",
    trip_status: trip.trip_status ?? trip.status ?? "",
    amount_paid: trip.amount_paid ?? "",
    transfer_method: trip.transfer_method ?? "",
    bank_name: trip.bank_name ?? "",
    account_number: trip.account_number ?? "",
    commission_transfer_date: trip.commission_transfer_date ?? "",
    assisted_by: trip.assisted_by ?? "",
    cancel_by: trip.cancel_by ?? trip.cancelled_by ?? "",
    cancel_reason: trip.cancel_reason ?? "",
    cancel_date: toDateInputValue(trip.cancel_date),
    sales_ids: salesIds,
  };
}

const OFFERED_STATUS_OPTIONS = WITHOUT_DRIVER_CHANGE_STATUS_OPTIONS;

const TRIP_STATUS_TO_EDIT_STATUS = {
  on_hold: "on_hold",
  pending: "pending",
  completed: "completed",
  terminated: "terminated",
  cancelled: "cancelled",
  offered: "pending",
  active: "pending",
  suspended: "on_hold",
  in_progress: "pending",
  progress: "pending",
  knsl: "terminated",
  cancel: "cancelled",
  معلقة: "on_hold",
  موقوفة: "on_hold",
  نشط: "pending",
  معروضة: "pending",
  "قيد التنفيذ": "pending",
  تم: "completed",
  تمت: "completed",
  ملغية: "cancelled",
  كنسل: "terminated",
  متكنسلة: "terminated",
};

function resolveTripEditStatus(trip) {
  return resolveWithoutDriverEditStatus(trip);
}

export { OFFERED_STATUS_OPTIONS, resolveTripEditStatus };

export function buildOfferedTripEditForm(trip) {
  if (!trip) {
    return {
      trip_date: "",
      from: "",
      to: "",
      trip_type: "",
      route_type: "",
      route_direction: "",
      subscription_type: "",
      total_price: "",
      our_commission: "",
      departure_time: "",
      return_time: "",
      trip_notes: "",
      status: "pending",
      driver_id: "",
      passengers_count: "",
      operation_days_text: "",
      sales_ids: [],
    };
  }

  const salesIds = Array.isArray(trip.sales)
    ? trip.sales.map((s) => String(s.id)).filter(Boolean)
    : [];

  return {
    trip_date: toDateInputValue(trip.trip_date),
    from: trip.from ?? "",
    to: trip.to ?? "",
    trip_type: trip.trip_type ?? "",
    route_type: trip.route_type ?? "",
    route_direction: trip.route_direction ?? "",
    subscription_type: trip.subscription_type ?? "",
    total_price: trip.total_price ?? "",
    our_commission: trip.our_commission ?? "",
    departure_time: String(trip.departure_time ?? "").slice(0, 5),
    return_time: String(trip.return_time ?? "").slice(0, 5),
    trip_notes: trip.trip_notes ?? trip.notes ?? "",
    status: resolveTripEditStatus(trip),
    driver_id: String(trip.driver?.id ?? trip.driver_id ?? ""),
    passengers_count: trip.passengers_count ?? "",
    operation_days_text: Array.isArray(trip.operation_days)
      ? trip.operation_days.join("، ")
      : "",
    sales_ids: salesIds,
  };
}

function formatApiTimeValue(value) {
  if (!value) return null;
  const v = String(value).trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(v)) return v;
  if (/^\d{2}:\d{2}$/.test(v)) return `${v}:00`;
  return v;
}

export function buildOfferedTripUpdatePayload(form, original) {
  const payload = {};
  const setIfChanged = (key, val, origKey = key) => {
    if (!valuesEqual(val, original?.[origKey])) payload[key] = val;
  };

  setIfChanged("trip_date", toDateInputValue(form.trip_date));
  setIfChanged("from", form.from);
  setIfChanged("to", form.to);
  setIfChanged("trip_type", form.trip_type);
  setIfChanged("route_type", form.route_type);
  setIfChanged("route_direction", form.route_direction);
  setIfChanged("subscription_type", form.subscription_type);
  setIfChanged("total_price", form.total_price);
  setIfChanged("our_commission", form.our_commission);
  setIfChanged("trip_notes", form.trip_notes);
  setIfChanged("status", form.status);
  setIfChanged("driver_id", form.driver_id);
  setIfChanged("passengers_count", form.passengers_count);

  const dep = formatApiTimeValue(form.departure_time);
  const origDep = formatApiTimeValue(original?.departure_time);
  if (dep && !valuesEqual(dep, origDep)) payload.departure_time = dep;

  const ret = formatApiTimeValue(form.return_time);
  const origRet = formatApiTimeValue(original?.return_time);
  if (ret && !valuesEqual(ret, origRet)) payload.return_time = ret;

  const newDays = String(form.operation_days_text ?? "").trim();
  const origDays = String(original?.operation_days_text ?? "").trim();
  if (!valuesEqual(newDays, origDays) && newDays) {
    payload.operation_days = newDays
      .split(/[،,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    payload.trip_days_count = payload.operation_days.length;
  }

  const origSales = [...(original?.sales_ids ?? [])].map(String).sort().join(",");
  const newSales = [...(form.sales_ids ?? [])].map(String).sort().join(",");
  if (origSales !== newSales && Array.isArray(form.sales_ids)) {
    payload.sales_ids = form.sales_ids;
  }

  return payload;
}

/** PUT /api/TripWithout/{id} — تعديل رحلة */
export async function updateOfferedTrip(tripId, form, original) {
  const payload = buildOfferedTripUpdatePayload(form, original);
  if (!Object.keys(payload).length) {
    const trip = await fetchTripWithoutDriverById(tripId).catch(() => fetchTripById(tripId));
    return { trip, message: "لا توجد تغييرات" };
  }

  const res = await fetch(`${API_BASE}/TripWithout/${tripId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await parseJsonResponse(res);
  const updated = normalizeTripResponse(json);
  let trip = updated?.id ? updated : null;
  if (!trip) {
    trip = await fetchTripWithoutDriverById(tripId).catch(() => fetchTripById(tripId));
  }
  if (isAssignPendingApprovalResponse(json)) {
    return {
      pendingApproval: true,
      message: json?.message,
      trip,
      ...json,
    };
  }
  return { ...json, trip, message: json?.message };
}

function valuesEqual(a, b) {
  return String(a ?? "").trim() === String(b ?? "").trim();
}

export function buildTripUpdateFormData(form, original) {
  const fd = new FormData();
  fd.append("_method", "PUT");

  const set = (key, val) => {
    if (val != null && val !== "") fd.append(key, String(val));
  };

  const setIfChanged = (key, val, orig) => {
    if (!valuesEqual(val, orig)) set(key, val);
  };

  setIfChanged("trip_date", toDateInputValue(form.trip_date), toDateInputValue(original?.trip_date));
  setIfChanged("trip_status", form.trip_status, original?.trip_status);
  setIfChanged("total_price", form.total_price, original?.total_price);
  setIfChanged("transfer_method", form.transfer_method, original?.transfer_method);
  setIfChanged("bank_name", form.bank_name, original?.bank_name);
  setIfChanged("account_number", form.account_number, original?.account_number);
  setIfChanged("commission_transfer_date", form.commission_transfer_date, original?.commission_transfer_date);
  setIfChanged("assisted_by", form.assisted_by, original?.assisted_by);
  setIfChanged("cancel_by", form.cancel_by, original?.cancel_by);
  setIfChanged("cancel_reason", form.cancel_reason, original?.cancel_reason);
  setIfChanged("cancel_date", toDateInputValue(form.cancel_date), toDateInputValue(original?.cancel_date));

  const origSales = [...(original?.sales_ids ?? [])].map(String).sort().join(",");
  const newSales = [...(form.sales_ids ?? [])].map(String).sort().join(",");
  if (origSales !== newSales && Array.isArray(form.sales_ids)) {
    form.sales_ids.forEach((id) => {
      if (id) fd.append("sales_ids[]", String(id));
    });
  }

  return fd;
}

export async function updateTrip(tripId, form, original) {
  const fd = buildTripUpdateFormData(form, original);
  const res = await fetch(`${API_BASE}/trips/${tripId}`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: fd,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      json?.message ||
      json?.error ||
      (typeof json?.errors === "object"
        ? Object.values(json.errors).flat().join(" — ")
        : null) ||
      `خطأ ${res.status}`;
    throw new Error(msg);
  }
  return fetchTripById(tripId);
}

async function parseJsonResponse(res) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      json?.message ||
      json?.error ||
      (typeof json?.errors === "object"
        ? Object.values(json.errors).flat().join(" — ")
        : null) ||
      `خطأ ${res.status}`;
    throw new Error(msg);
  }
  return json;
}

/** POST /api/tripwithoutdriver/create */
export async function createTripWithoutDriver(payload) {
  const res = await fetch(`${API_BASE}/tripwithoutdriver/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res);
}

/** DELETE /api/trip-without-driver/{id} */
export async function deleteTripWithoutDriver(tripId) {
  const res = await fetch(`${API_BASE}/trip-without-driver/${tripId}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  return parseJsonResponse(res);
}

/** POST /api/trip/passenger/request-add */
export async function requestAddPassenger(payload) {
  const body = { ...payload };
  if (body.customer_id != null && body.customer_id !== "") {
    const cid = Number(body.customer_id);
    if (Number.isNaN(cid) || cid <= 0) {
      throw new Error("معرّف العميل غير صالح — اختر العميل من القائمة");
    }
    body.customer_id = cid;
  }
  if (body.gender === "ذكر") body.gender = "male";
  if (body.gender === "أنثى") body.gender = "female";

  const res = await fetch(`${API_BASE}/trip/passenger/request-add`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  return parseJsonResponse(res);
}

/** POST /api/trip/passenger/request-delete — يتطلب trip_id + customer_id */
export async function requestDeletePassenger({ tripId, customerId, passengerId }) {
  const body = { trip_id: Number(tripId) };

  const cid = customerId ?? null;
  if (cid != null && cid !== "") {
    body.customer_id = Number(cid);
  } else if (passengerId != null && passengerId !== "") {
    body.customer_id = Number(passengerId);
  }

  if (body.customer_id == null || Number.isNaN(body.customer_id)) {
    throw new Error("لا يمكن تحديد العميل المراد حذفه من الرحلة");
  }

  const res = await fetch(`${API_BASE}/trip/passenger/request-delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  return parseJsonResponse(res);
}

/** GET /api/passenger-requests */
export async function fetchPassengerRequests(status) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`${API_BASE}/passenger-requests${qs}`, {
    headers: { Accept: "application/json" },
  });
  const json = await parseJsonResponse(res);
  if (Array.isArray(json)) return json;
  return json?.data ?? json?.requests ?? [];
}

/** POST /api/trip/passenger/request-action/{id} — status: approved | rejected */
export async function passengerRequestAction(requestId, status) {
  const id = String(requestId ?? "").trim();
  if (!id) throw new Error("معرّف الطلب غير صالح");
  const res = await fetch(`${API_BASE}/trip/passenger/request-action/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ status }),
  });
  return parseJsonResponse(res);
}

import { fetchCustomersList } from "./customerService.js";

/** @deprecated استخدم fetchCustomersList */
export async function fetchAllCustomers() {
  return fetchCustomersList();
}
