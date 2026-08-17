import { normalizeMediaUrl } from "../lib/driverMedia.js";
import { getIdToken } from "./authService.js";
import { normalizeRefundMethodApi, REFUND_METHOD_API } from "../lib/refundMethods.js";
import { fetchApprovedRefundDriverRows } from "./refundService.js";
import { buildTerminatedWithoutDriverPayload } from "./tripService.js";
import {
  appendApiActorToFormData,
  applyTrackingActorToFormData,
  fetchApiActorContext,
  fetchTrackingActor,
  withApiActorPayload,
  withApiActorFormData,
} from "../lib/assignmentContext.js";
import { trackedFetch } from "../lib/trackedApi.js";

const API_BASE = "/api";

function asList(json) {
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.data)) return json.data;
  if (Array.isArray(json?.value)) return json.value;
  if (Array.isArray(json?.requests)) return json.requests;
  if (Array.isArray(json?.trip_edit_requests)) return json.trip_edit_requests;
  if (Array.isArray(json?.brokers)) return json.brokers;
  return [];
}

export function generateBrokerCode() {
  const n = Math.floor(1000 + Math.random() * 9000);
  return `MED-${n}#`;
}

/** UI label ↔ API value (percent | cash) */
export function commissionTypeToApi(value) {
  const v = String(value ?? "").trim().toLowerCase();
  if (
    v === "percent"
    || v === "percentage"
    || v === "%"
    || v.includes("نسبة")
  ) {
    return "percent";
  }
  if (v === "cash" || v.includes("نقدي") || v === "sr") {
    return "cash";
  }
  return "cash";
}

export function commissionTypeFromApi(value) {
  return commissionTypeToApi(value) === "cash" ? "نقدي" : "نسبة مئوية";
}

/** قيمة النموذج الداخلية للواجهة */
export function commissionTypeToForm(value) {
  return commissionTypeToApi(value);
}

/** هاتف الواجهة (9 أرقام تبدأ بـ 5) → صيغة API 9665xxxxxxxx */
export function brokerPhoneToApi(phone) {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("966")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 9 && digits.startsWith("5")) return `966${digits}`;
  if (digits.length === 10 && digits.startsWith("5")) return `966${digits.slice(0, 9)}`;
  return digits ? `966${digits}` : "";
}

export function normalizeBroker(item) {
  if (!item) return null;
  const rawImage =
    item.national_id_image ??
    item.national_id_image_url ??
    item.photo_url ??
    item.image_url ??
    item.photo ??
    "";
  const rawPath = typeof rawImage === "string" ? rawImage.trim() : "";
  const photoUrl = normalizeMediaUrl(rawPath);

  return {
    id: item.id,
    name: item.name ?? item.full_name ?? "",
    last_name: item.last_name ?? "",
    phone: item.phone ?? "",
    email: item.email ?? "",
    address: item.address ?? item.city ?? "",
    broker_code: item.code ?? item.broker_code ?? generateBrokerCode(),
    code: item.code ?? item.broker_code ?? "",
    commission: Number(item.commission ?? item.commission_percent ?? item.commission_value ?? 0) || 0,
    commission_type: commissionTypeFromApi(item.commission_type),
    balance: Number(item.wallet_balance ?? item.balance ?? item.wallet ?? 0) || 0,
    completed_trips: Number(item.completed_trips ?? item.completed_trips_count ?? 0) || 0,
    trips_count: Number(item.total_trips ?? item.trips_count ?? 0) || 0,
    active_trips: Number(
      item.pending_trips ?? item.active_trips ?? item.active_trips_count ?? 0,
    ) || 0,
    clients_count: Number(item.clients_count ?? item.total_clients ?? 0) || 0,
    nationality: item.nationality ?? "",
    identity_number: item.national_id ?? item.identity_number ?? item.id_number ?? "",
    national_id: item.national_id ?? item.identity_number ?? item.id_number ?? "",
    national_id_image: photoUrl,
    national_id_image_raw: rawPath,
    photo_url: photoUrl,
    driver_id: item.driver_id ?? item.driverId ?? item.driver?.id ?? null,
    is_driver_broker: Boolean(
      item.driver_id ?? item.driverId ?? item.driver?.id ??
      item.is_driver ?? item.from_driver ??
      (String(item.type ?? item.broker_type ?? "").toLowerCase() === "driver")
    ),
    bank_name: item.bank_name ?? "",
    account_owner: item.account_holder_name ?? item.account_owner ?? "",
    account_holder_name: item.account_holder_name ?? item.account_owner ?? "",
    account_number: item.account_number ?? item.bank_account_number ?? "",
    status: item.status ?? "active",
    notes: item.notes ?? "",
  };
}

function appendFormData(fd, key, value) {
  if (value == null || value === "") return;
  fd.append(key, value instanceof File ? value : String(value));
}

/** يبني FormData حسب عقد الـ API */
export function buildBrokerFormData(payload) {
  const fd = new FormData();
  appendFormData(fd, "name", String(payload.name ?? "").trim());
  appendFormData(fd, "code", String(payload.code ?? payload.broker_code ?? "").trim() || generateBrokerCode());
  appendFormData(fd, "phone", brokerPhoneToApi(payload.phone));
  appendFormData(fd, "national_id", String(payload.national_id ?? payload.identity_number ?? "").trim());
  appendFormData(fd, "commission_type", commissionTypeToApi(payload.commission_type));
  appendFormData(fd, "commission", Number(payload.commission) || 0);
  appendFormData(fd, "bank_name", String(payload.bank_name ?? "").trim());
  appendFormData(fd, "account_number", String(payload.account_number ?? "").trim());
  appendFormData(
    fd,
    "account_holder_name",
    String(payload.account_holder_name ?? payload.account_owner ?? "").trim(),
  );

  const image = payload.national_id_image ?? payload.photo;
  if (image instanceof File) {
    fd.append("national_id_image", image);
  }

  return fd;
}

async function parseBrokerResponse(res) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      (typeof json?.errors === "object"
        ? Object.values(json.errors).flat().join(" — ")
        : null) ||
      json?.message ||
      json?.error ||
      `خطأ ${res.status}`;
    throw new Error(msg);
  }
  return normalizeBroker(json?.broker ?? json?.data ?? json);
}

/** GET /api/brokers — يفضّل /brokers/statistics لإحصائيات الرحلات والرصيد */
export async function fetchBrokers(signal) {
  const headers = await authJsonHeaders();
  let res = await fetch(`${API_BASE}/brokers/statistics`, { headers, signal });
  if (!res.ok) {
    res = await fetch(`${API_BASE}/brokers`, { headers, signal });
  }
  if (!res.ok) throw new Error(`فشل تحميل الوسطاء (${res.status})`);
  const json = await res.json();
  const list = asList(json?.data ?? json);
  return list.map(normalizeBroker).filter(Boolean);
}

/** GET /api/brokers/:id */
export async function fetchBrokerById(id, signal) {
  if (id == null || id === "") throw new Error("معرّف الوسيط غير متوفر");
  const headers = await authJsonHeaders();
  const res = await fetch(`${API_BASE}/brokers/${id}`, {
    headers,
    signal,
  });
  if (!res.ok) throw new Error(`فشل تحميل تفاصيل الوسيط (${res.status})`);
  const json = await res.json();
  return normalizeBroker(json?.broker ?? json?.data ?? json);
}

async function authJsonHeaders(json = false) {
  const token = await getIdToken();
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

function normalizeBrokerTripRow(t) {
  const totalPrice = Number(t.total_price ?? t.price ?? 0) || 0;
  const amountPaid = Number(t.amount_paid ?? 0) || 0;
  const remaining = t.remaining_amount != null
    ? Number(t.remaining_amount) || 0
    : Math.max(0, totalPrice - amountPaid);
  return {
    id: t.id ?? t.trip_id,
    from: t.from ?? t.from_location ?? "",
    to: t.to ?? t.to_location ?? "",
    status: t.status ?? t.trip_status ?? "",
    trip_status: t.trip_status ?? t.status ?? "",
    total_price: totalPrice,
    amount_paid: amountPaid,
    remaining_amount: remaining,
    our_commission: Number(t.our_commission ?? 0) || 0,
    broker_commission: Number(
      t.broker_commission ?? t.commission_amount ?? 0,
    ) || 0,
    date: t.trip_date ?? t.start_date ?? t.date ?? null,
    trip_date: t.trip_date ?? t.start_date ?? t.date ?? null,
    created_at: t.created_at ?? t.createdAt ?? null,
  };
}

function mergeBrokerTripDates(row, meta) {
  if (!meta) return row;
  const tripDate = row.trip_date ?? meta.trip_date ?? null;
  const createdAt = row.created_at ?? meta.created_at ?? null;
  return {
    ...row,
    trip_date: tripDate,
    created_at: createdAt,
    date: createdAt,
  };
}

/** تواريخ الرحلة من can-withdraw (قائمة trips لا تُرجع created_at / trip_date) */
async function fetchBrokerTripDateMeta(brokerId, signal) {
  try {
    const res = await fetch(`${API_BASE}/brokers/can-withdraw`, {
      headers: await authJsonHeaders(),
      signal,
    });
    if (!res.ok) return new Map();
    const json = await res.json();
    const blocks = Array.isArray(json?.data) ? json.data : asList(json);
    const block = blocks.find((b) => String(b.broker?.id) === String(brokerId));
    const brokerCreated = block?.broker?.created_at ?? block?.broker?.createdAt ?? null;
    const trips = block?.trips ?? [];
    const map = new Map();
    for (const t of trips) {
      const tripId = t.id ?? t.trip_id;
      if (tripId == null) continue;
      map.set(String(tripId), {
        trip_date: t.trip_date ?? t.start_date ?? t.date ?? null,
        created_at: t.created_at ?? t.createdAt ?? brokerCreated ?? null,
      });
    }
    return map;
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    return new Map();
  }
}

async function fetchTripCreatedMeta(tripId, signal) {
  const res = await fetch(`${API_BASE}/trips-without-driver/${tripId}`, {
    headers: await authJsonHeaders(),
    signal,
  });
  if (!res.ok) return null;
  const json = await res.json();
  const trip = json?.data ?? json?.trip ?? json;
  if (!trip || typeof trip !== "object") return null;
  return {
    trip_date: trip.trip_date ?? trip.start_date ?? trip.date ?? null,
    created_at: trip.created_at ?? trip.createdAt ?? null,
  };
}

async function enrichBrokerTripsMissingDates(rows, signal) {
  const missing = rows.filter((r) => r.id != null && !r.created_at);
  if (!missing.length) return rows;

  const pairs = await Promise.all(
    missing.map(async (row) => {
      try {
        const meta = await fetchTripCreatedMeta(row.id, signal);
        return [String(row.id), meta];
      } catch (e) {
        if (e?.name === "AbortError") throw e;
        return [String(row.id), null];
      }
    }),
  );

  const metaById = new Map(pairs.filter(([, meta]) => meta));
  return rows.map((row) => mergeBrokerTripDates(row, metaById.get(String(row.id))));
}

/** GET /api/brokers/:id/trips — تفاصيل رحلات الوسيط */
export async function fetchBrokerTrips(id, signal) {
  if (id == null || id === "") throw new Error("معرّف الوسيط غير متوفر");
  const headers = await authJsonHeaders();
  const [res, dateMeta] = await Promise.all([
    fetch(`${API_BASE}/brokers/${id}/trips`, { headers, signal }),
    fetchBrokerTripDateMeta(id, signal),
  ]);
  if (!res.ok) throw new Error(`فشل تحميل رحلات الوسيط (${res.status})`);
  const json = await res.json();
  const list = Array.isArray(json?.data) ? json.data : asList(json);
  const rows = list.map((raw) => {
    const row = normalizeBrokerTripRow(raw);
    return mergeBrokerTripDates(row, dateMeta.get(String(row.id)));
  });
  return enrichBrokerTripsMissingDates(rows, signal);
}

/** POST /api/broker-withdraw-request */
export async function submitBrokerWithdrawRequest({ trip_id, broker_id }) {
  const res = await trackedFetch(`${API_BASE}/broker-withdraw-request`, {
    method: "POST",
    headers: await authJsonHeaders(true),
    body: JSON.stringify({
      trip_id: Number(trip_id) || trip_id,
      broker_id: Number(broker_id) || broker_id,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error || `فشل طلب السحب (${res.status})`);
  }
  return json;
}

/** طلبات تعديل معتمدة وغير مدفوعة — GET /api/trip-edit-requestsapproved */
function isUnpaidEditRequest(row) {
  return Number(row?.is_paid ?? 0) === 0;
}

function isApprovedEditRequest(row) {
  const st = String(row?.status ?? row?.request_status ?? "").toLowerCase();
  if (!st) return true;
  return st === "approved" || st === "موافق";
}

function isPendingEditRequest(row) {
  const st = String(row?.status ?? row?.request_status ?? "pending").toLowerCase();
  return st === "pending" || st === "معلق";
}

async function fetchTripEditRequestsFromPaths(paths, signal) {
  for (const segment of paths) {
    try {
      const res = await fetch(`${API_BASE}/${segment}`, {
        headers: await authJsonHeaders(),
        signal,
      });
      if (!res.ok) continue;
      const json = await res.json();
      return asList(json);
    } catch (err) {
      if (err?.name === "AbortError") throw err;
    }
  }
  return [];
}

/** GET /api/trip-edit-requests — طلبات معلّقة (سحب وسيط / استرداد / تعديل رحلة) */
export async function fetchPendingTripEditRequests(signal) {
  const list = await fetchTripEditRequestsFromPaths(
    ["trip-edit-requests", "trip-edit-requeststest"],
    signal,
  );
  return list.filter(isPendingEditRequest);
}

function resolveDriverIdFromEditRequest(row) {
  if (!row || typeof row !== "object") return null;
  const ch = mergedEditChangeValues(row);
  const nested =
    row.request_data && typeof row.request_data === "object" ? row.request_data : {};
  const id =
    ch.driver_id
    ?? ch.driverId
    ?? nested.driver_id
    ?? row.driver_id
    ?? row.driverId
    ?? row.trip?.driver_id
    ?? row.trip?.driver?.id
    ?? ch.assigned_driver_id
    ?? row.assigned_driver_id;
  if (id == null || id === "") return null;
  const s = String(id).trim();
  return s || null;
}

/** sales_id / account_id / driver_id من حقل changes في طلب التعديل */
export function resolveEditRequestActorFromRow(row) {
  if (!row || typeof row !== "object") {
    return { sales_id: null, account_id: null, driver_id: null };
  }
  const ch = mergedEditChangeValues(row);
  const sales_id = ch.sales_id ?? ch.sale_id ?? row.sales_id ?? null;
  const account_id = ch.account_id ?? row.account_id ?? null;
  const driver_id = resolveDriverIdFromEditRequest(row);
  return {
    sales_id: sales_id != null && sales_id !== "" ? String(sales_id) : null,
    account_id: account_id != null && account_id !== "" ? String(account_id) : null,
    driver_id,
  };
}

function parseApproveError(json, status) {
  return (
    json?.message
    ?? json?.error
    ?? (typeof json?.errors === "object"
      ? Object.values(json.errors).flat().join(" — ")
      : null)
    ?? `فشل الموافقة (${status})`
  );
}

const TRIP_WITHOUT_UNSUPPORTED_EDIT_KEYS = new Set([
  "refund_to_wallet",
  "wallet_refund_amount",
  "is_settlement",
]);

function mergedEditChangeValues(row) {
  const ch = parseChangesObject(row?.changes);
  const extra = row?.new_values ?? row?.new_data ?? row?.after ?? {};
  return typeof extra === "object" && !Array.isArray(extra) ? { ...ch, ...extra } : ch;
}

function editChangeFlagIsOn(value) {
  if (value == null || value === "") return false;
  const s = String(value).trim().toLowerCase();
  if (s === "0" || s === "false" || s === "no" || s === "off") return false;
  if (s === "1" || s === "true" || s === "yes" || s === "on") return true;
  const n = Number(value);
  return Number.isFinite(n) && n !== 0;
}

/** طلبات يطبّقها السيرفر من changes المحفوظة — POST بدون جسم (مثل Postman) */
export function tripEditApproveUsesStoredChanges(row) {
  const t = String(row?.request_type ?? "").toLowerCase();
  return (
    t === "driver_assignment"
    || t === "refund"
    || t === "driver_refund"
    || t === "driver_refund_request"
    || t === "broker_withdraw"
  );
}

function editRowNeedsTripWithoutTerminatedSanitize(row) {
  if (tripEditApproveUsesStoredChanges(row)) return false;

  const ch = mergedEditChangeValues(row);
  if (editChangeFlagIsOn(ch.refund_to_wallet)) return true;
  if (ch.wallet_refund_amount != null && ch.wallet_refund_amount !== "" && Number(ch.wallet_refund_amount) !== 0) {
    return true;
  }
  if (editChangeFlagIsOn(ch.is_settlement)) return true;
  return false;
}

function terminatedPayloadFromEditRow(row) {
  const ch = mergedEditChangeValues(row);
  const nextAmt = Number(ch.next_payment_amount);
  const hasNext =
    ch.next_payment_date
    && Number.isFinite(nextAmt)
    && nextAmt > 0;
  return buildTerminatedWithoutDriverPayload({
    collectedAmount:
      ch.actual_collected_amount ?? ch.collected_amount ?? ch.amount_collected,
    newCommission: ch.new_commission ?? ch.our_commission,
    action: hasNext ? "next_payment" : "settlement",
    nextPaymentDate: ch.next_payment_date,
    nextPaymentAmount: ch.next_payment_amount,
  });
}

function extractPendingEditRequestId(json) {
  if (!json || typeof json !== "object") return null;
  return (
    json.trip_edit_request_id
    ?? json.request_id
    ?? json.data?.trip_edit_request_id
    ?? json.data?.request_id
    ?? json.trip_edit_request?.id
  );
}

async function putTripWithoutTerminated(tripId, payload) {
  const res = await fetch(`${API_BASE}/TripWithout/${encodeURIComponent(tripId)}`, {
    method: "PUT",
    headers: await authJsonHeaders(true),
    body: JSON.stringify(await withApiActorPayload(payload)),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(parseApproveError(json, res.status));
  }
  return json;
}

/** إعادة تطبيق متكنسلة بصيغة Postman ثم إغلاق الطلب القديم */
async function approveTerminatedTripWithoutViaReapply(oldId, row, driverId) {
  const tripId = resolveEditRequestTripId(row);
  if (!tripId) {
    throw new Error("معرّف الرحلة غير متوفر في طلب التعديل");
  }
  const payload = terminatedPayloadFromEditRow(row);
  const applied = await putTripWithoutTerminated(tripId, payload);
  const newReqId = extractPendingEditRequestId(applied);
  const newIdStr = newReqId != null ? String(newReqId) : null;

  if (newIdStr && newIdStr !== String(oldId)) {
    await approveTripEditRequest(newIdStr, {
      driver_id: driverId,
      editRequestRow: null,
      skipSanitize: true,
    });
    await rejectTripEditRequest(oldId).catch(() => {});
    return applied;
  }

  try {
    await approveTripEditRequest(oldId, {
      driver_id: driverId,
      editRequestRow: null,
      skipSanitize: true,
    });
    return applied;
  } catch (err) {
    const msg = String(err?.message ?? "");
    if (msg.includes("refund_to_wallet") || msg.includes("wallet_refund")) {
      await rejectTripEditRequest(oldId);
      return { ...applied, message: "تم تطبيق التسوية وإغلاق الطلب القديم" };
    }
    throw err;
  }
}

/** POST /api/trip-edit-approve/{id} — يطبّق التعديل (مثل إسناد سائق) */
export async function approveTripEditRequest(id, {
  driver_id,
  driverId,
  editRequestRow,
  skipSanitize = false,
} = {}) {
  const rowActor = editRequestRow ? resolveEditRequestActorFromRow(editRequestRow) : {};
  const resolvedDriver = driver_id ?? driverId ?? rowActor.driver_id;
  const bareApprove = editRequestRow && tripEditApproveUsesStoredChanges(editRequestRow);
  if (
    !skipSanitize
    && editRequestRow
    && editRowNeedsTripWithoutTerminatedSanitize(editRequestRow)
  ) {
    return approveTerminatedTripWithoutViaReapply(id, editRequestRow, resolvedDriver);
  }

  const headers = await authJsonHeaders();
  const init = { method: "POST", headers };

  if (bareApprove) {
    const fd = new FormData();
    const sessionActor = await fetchApiActorContext({ refresh: true });
    const tracking = await fetchTrackingActor({
      sales_id: rowActor.sales_id ?? sessionActor.sales_id,
      account_id: rowActor.account_id ?? sessionActor.account_id,
    });
    applyTrackingActorToFormData(fd, tracking);
    appendApiActorToFormData(fd, sessionActor, tracking);
    init.body = fd;
  } else {
    const fd = new FormData();
    if (resolvedDriver != null && resolvedDriver !== "") {
      fd.append("driver_id", String(resolvedDriver));
    }
    const sessionActor = await fetchApiActorContext();
    appendApiActorToFormData(fd, sessionActor, {
      sales_id: rowActor.sales_id ?? sessionActor.sales_id,
      account_id: rowActor.account_id ?? sessionActor.account_id,
    });
    init.body = fd;
  }

  const res = await fetch(`${API_BASE}/trip-edit-approve/${encodeURIComponent(id)}`, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = parseApproveError(json, res.status);
    if (
      !skipSanitize
      && editRequestRow
      && !tripEditApproveUsesStoredChanges(editRequestRow)
      && (msg.includes("refund_to_wallet") || msg.includes("wallet_refund"))
    ) {
      return approveTerminatedTripWithoutViaReapply(id, editRequestRow, resolvedDriver);
    }
    throw new Error(msg);
  }
  return json;
}

/** POST /api/trip-edit-reject/{id} */
export async function rejectTripEditRequest(id, { reason } = {}) {
  const headers = await authJsonHeaders();
  const init = { method: "POST", headers };
  const note = String(reason ?? "").trim();
  if (note) {
    const fd = new FormData();
    fd.append("reason", note);
    fd.append("notes", note);
    init.body = await withApiActorFormData(fd);
  }

  const res = await trackedFetch(`${API_BASE}/trip-edit-reject/${encodeURIComponent(id)}`, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(parseApproveError(json, res.status));
  }
  return json;
}

export { resolveDriverIdFromEditRequest };

async function fetchApprovedTripEditRequestsList(signal) {
  return fetchTripEditRequestsFromPaths(
    ["trip-edit-requestsapproved", "trip-edit-requeststest"],
    signal,
  );
}

/** قائمة طلبات التعديل المعتمدة (إضافة دفعة — is_paid=0) */
export async function fetchApprovedTripEditRequests(signal) {
  return fetchApprovedTripEditRequestsList(signal);
}

function parseChangesObject(raw) {
  if (!raw) return {};
  if (Array.isArray(raw)) {
    if (raw.length === 1 && raw[0] && typeof raw[0] === "object" && !Array.isArray(raw[0])) {
      return raw[0];
    }
    return {};
  }
  if (typeof raw === "object") return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parseChangesObject(parsed);
    } catch {
      return {};
    }
  }
  return {};
}

function resolveEditRequestTripId(row) {
  const ch = parseChangesObject(row.changes);
  return row.trip_id ?? ch.trip_id ?? row.trip?.id ?? ch.trip?.id;
}

function isAnotherDriverRefundRow(row) {
  const ch = parseChangesObject(row.changes);
  const method = normalizeRefundMethodApi(
    ch.refund_method ?? row.refund_method ?? ch.method ?? "",
  );
  return method === REFUND_METHOD_API.another_driver;
}

async function fetchApprovedAnotherDriverRefunds(signal) {
  try {
    return await fetchApprovedRefundDriverRows(signal);
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    return [];
  }
}

function isDriverRefundRequestType(row) {
  const t = String(row.request_type ?? "").toLowerCase();
  return t === "driver_refund" || t === "driver_refund_request";
}

function shouldIncludeTripEditRefundRow(row) {
  if (isDriverRefundRequestType(row)) return true;
  if (String(row.request_type ?? "").toLowerCase() !== "refund") return false;
  const tripId = resolveEditRequestTripId(row);
  if (tripId != null && tripId !== "") {
    return isAnotherDriverRefundRow(row);
  }
  const ch = parseChangesObject(row.changes);
  return Boolean(ch.driver_id ?? row.driver_id);
}

function buildRefundRecipientLabel({
  tripEditRequestId,
  refundAmount,
  driverName,
  salesName,
  tripId,
  isDriverBalanceRefund,
}) {
  const who = driverName || salesName || "مستفيد";
  if (isDriverBalanceRefund || tripId == null || tripId === "") {
    return `${who} — استرداد رصيد: ${refundAmount} ر.س — طلب #${tripEditRequestId}`;
  }
  return `${who} — المبلغ المسترد : ${refundAmount} ر.س — طلب #${tripEditRequestId}`;
}

function rowToMapPayload(row) {
  const ch = parseChangesObject(row.changes);
  return {
    id: row.id,
    request_id: row.id,
    broker_id: row.broker_id ?? ch.broker_id,
    trip_id: row.trip_id ?? ch.trip_id,
    broker: row.broker,
    trip: row.trip,
    changes: ch,
    is_paid: row.is_paid,
    sales_name: row.sales_name,
  };
}

/** وسطاء بسحب معتمد ولم تُسدَّد بعد (is_paid=0) — للقائمة في إضافة دفعة */
export async function fetchApprovedBrokerWithdrawals(signal) {
  try {
    const list = await fetchApprovedTripEditRequestsList(signal);
    const rows = list.filter((row) => {
      if (String(row.request_type ?? "").toLowerCase() !== "broker_withdraw") return false;
      if (!isUnpaidEditRequest(row)) return false;
      return isApprovedEditRequest(row);
    });
    return mapApprovedBrokerWithdrawRows(rows.map(rowToMapPayload));
  } catch {
    return [];
  }
}

/** جلب طلبات الوسيط والاسترداد غير المدفوعة دفعة واحدة */
export async function fetchUnpaidApprovedPaymentRequests(signal) {
  const [list, driverRefunds] = await Promise.all([
    fetchApprovedTripEditRequestsList(signal).catch(() => []),
    fetchApprovedAnotherDriverRefunds(signal),
  ]);

  const unpaidApproved = list.filter((row) => isUnpaidEditRequest(row) && isApprovedEditRequest(row));

  const brokerWithdrawals = mapApprovedBrokerWithdrawRows(
    unpaidApproved
      .filter((row) => String(row.request_type ?? "").toLowerCase() === "broker_withdraw")
      .map(rowToMapPayload),
  );

  const refundById = new Map();

  unpaidApproved
    .filter(shouldIncludeTripEditRefundRow)
    .forEach((row) => {
      const ch = parseChangesObject(row.changes);
      const amount = Number(ch.refund_amount ?? row.refund_amount ?? 0) || 0;
      const tripEditRequestId = row.id ?? row.request_id;
      const tripId = resolveEditRequestTripId(row);
      const driverId = ch.driver_id ?? row.driver_id ?? null;
      if (!tripEditRequestId) return;
      if ((tripId == null || tripId === "") && !driverId) return;
      const sales = row.sales_name ? String(row.sales_name).trim() : "";
      const isDriverBalanceRefund = (tripId == null || tripId === "") && Boolean(driverId);
      refundById.set(String(tripEditRequestId), {
        tripEditRequestId,
        tripId: tripId != null && tripId !== "" ? String(tripId) : null,
        driverId: driverId != null ? String(driverId) : null,
        refundAmount: amount,
        driverName: ch.driver_name ?? row.driver_name ?? null,
        salesName: sales,
        isDriverBalanceRefund,
        refundMethod: ch.refund_method ?? row.refund_method ?? "",
        label: buildRefundRecipientLabel({
          tripEditRequestId,
          refundAmount: amount,
          driverName: ch.driver_name ?? row.driver_name ?? null,
          salesName: sales,
          tripId,
          isDriverBalanceRefund,
        }),
      });
    });

  for (const r of driverRefunds) {
    const key = String(r.tripEditRequestId);
    if (Number(r.raw?.is_paid ?? 0) === 1) continue;
    refundById.set(key, {
      ...r,
      label: buildRefundRecipientLabel({
        tripEditRequestId: r.tripEditRequestId,
        refundAmount: r.refundAmount,
        driverName: r.driverName,
        salesName: r.salesName,
        tripId: r.tripId,
        isDriverBalanceRefund: r.isDriverBalanceRefund,
      }),
    });
  }

  const refunds = Array.from(refundById.values()).filter(
    (r) => r.tripEditRequestId && (r.tripId || r.driverId),
  );

  return { brokerWithdrawals, refunds };
}

function mapApprovedBrokerWithdrawRows(list) {
  return (Array.isArray(list) ? list : []).map((row) => {
    const broker = normalizeBroker(row.broker ?? {});
    const trip = normalizeBrokerTripRow(row.trip ?? {});
    const ch = parseChangesObject(row.changes);
    return {
      broker,
      brokerId: broker?.id ?? row.broker_id ?? ch.broker_id,
      trip,
      tripId: trip?.id ?? row.trip_id ?? ch.trip_id,
      tripEditRequestId: row.id ?? row.request_id ?? row.trip_edit_request_id,
      amount: Number(ch.amount ?? row.amount ?? trip.broker_commission ?? trip.our_commission ?? 0) || 0,
      isPaid: Number(row.is_paid ?? 0) === 1,
    };
  }).filter((r) => r.brokerId && r.tripId && r.tripEditRequestId && !r.isPaid);
}

function formatPaymentRecipientLabel(displayName, amount) {
  const who = String(displayName ?? "").trim() || "—";
  const n = Number(amount);
  const amt = Number.isFinite(n) ? `${n.toLocaleString("ar-SA")} ر.س` : "";
  return amt ? `${who} — ${amt}` : who;
}

/** كل سحوبات الوسطاء المعتمدة وغير المدفوعة — بدون فلترة بالرحلة */
export function listApprovedBrokerRecipients(rows) {
  return (Array.isArray(rows) ? rows : []).map((r) => {
    const brokerLabel =
      [r.broker?.name, r.broker?.last_name].filter(Boolean).join(" ").trim()
      || r.broker?.name?.trim()
      || `وسيط #${r.brokerId}`;
    return {
      id: r.tripEditRequestId,
      trip_edit_request_id: r.tripEditRequestId,
      broker_id: r.brokerId,
      name: formatPaymentRecipientLabel(brokerLabel, r.amount),
      last_name: "",
      phone: r.broker?.phone ?? "",
      broker_code: r.broker?.broker_code ?? "",
      withdraw_amount: r.amount,
      trip_id: r.tripId,
    };
  });
}

/** @deprecated استخدم listApprovedBrokerRecipients */
export function filterApprovedBrokerRecipients(rows, _tripId) {
  return listApprovedBrokerRecipients(rows);
}

/** طلبات استرداد معتمدة وغير مدفوعة — للقائمة في إضافة دفعة */
export async function fetchApprovedRefundEditRequests(signal) {
  try {
    const { refunds } = await fetchUnpaidApprovedPaymentRequests(signal);
    return refunds;
  } catch {
    return [];
  }
}

/** كل طلبات الاسترداد المعتمدة وغير المدفوعة — للقائمة في إضافة دفعة (بدون فلترة بالرحلة) */
export function listApprovedRefundRecipients(rows) {
  return (Array.isArray(rows) ? rows : []).map((r) => {
    const who = r.driverName || r.salesName || "مستفيد";
    return {
      id: r.tripEditRequestId,
      trip_edit_request_id: r.tripEditRequestId,
      name: formatPaymentRecipientLabel(who, r.refundAmount),
      last_name: "",
      phone: r.driverPhone ?? "",
      refund_amount: r.refundAmount,
      driver_id: r.driverId,
      trip_id: r.tripId,
      request_id: r.tripEditRequestId,
    };
  });
}

/** @deprecated استخدم listApprovedRefundRecipients — لا يُفلتر بالرحلة */
export function filterApprovedRefundRecipients(rows, _tripId) {
  return listApprovedRefundRecipients(rows);
}

/** POST /api/brokers — FormData */
export async function createBroker(payload) {
  const body = await withApiActorFormData(buildBrokerFormData(payload));
  const res = await fetch(`${API_BASE}/brokers`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body,
  });
  return parseBrokerResponse(res);
}

/** POST /api/brokers/:id — FormData (فيه صورة) */
export async function updateBroker(id, payload) {
  if (id == null || id === "") throw new Error("معرّف الوسيط غير متوفر");
  const body = await withApiActorFormData(buildBrokerFormData(payload));
  const res = await fetch(`${API_BASE}/brokers/${id}`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body,
  });
  return parseBrokerResponse(res);
}

/** DELETE /api/brokers/:id */
export async function deleteBroker(id) {
  if (id == null || id === "") throw new Error("معرّف الوسيط غير متوفر");
  const res = await trackedFetch(`${API_BASE}/brokers/${id}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error || `فشل حذف الوسيط (${res.status})`);
  }
  return true;
}
