import { getIdToken } from "./authService.js";
import {
  isOpaqueActorOrAccountLabel,
  resolvePaymentRecordAccountName,
} from "../lib/paymentRequestDisplay.jsx";
import { fetchPlatformAccounts } from "./platformAccountsService.js";
import { fetchPaymentRequests } from "./paymentRequestService.js";
import {
  buildSalesNameByKey,
  fetchSalesById,
  fetchSalesList,
  resolveSalesDisplayName,
} from "./salesService.js";
import {
  mergeTripRecordsForReport,
  resolveTripCustomerContact,
  resolveTripCommissionAmount,
} from "./tripService.js";
import {
  fetchCustomerDetails,
  fetchCustomersList,
  findCustomerIdByPassenger,
} from "./customerService.js";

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

/** نص آمن — يمنع [object Object] ويستخرج الاسم من كائنات API */
export function safeScalarString(value) {
  if (value == null) return "";
  if (typeof value === "object") {
    return safeScalarString(
      value.name
      ?? value.full_name
      ?? value.fullName
      ?? value.label
      ?? value.email,
    );
  }
  const s = String(value).trim();
  if (s === "[object Object]") return "";
  return s;
}

function matchTripHistoryPayment(trip, rowPaid) {
  const history =
    trip?.payment_history
    ?? trip?.payments
    ?? trip?.trip_payments
    ?? [];
  if (!Array.isArray(history) || !history.length) return null;
  const exact = history.find((p) => {
    const amt = Number(p.amount ?? p.paid_amount ?? p.amount_paid ?? 0);
    return Math.abs(amt - rowPaid) < 0.02;
  });
  return exact ?? history[history.length - 1];
}

function resolveDisplayCommission(row, trip, historyPay) {
  const fromTrip = resolveTripCommissionAmount(trip);
  if (fromTrip != null && Number.isFinite(fromTrip)) {
    return Math.max(0, fromTrip);
  }
  const fromPayment = parseMoney(
    historyPay?.our_commission
    ?? historyPay?.new_commission,
  );
  if (fromPayment > 0) return fromPayment;
  const fromReport = Number(row.commission);
  if (Number.isFinite(fromReport) && fromReport > 0) return fromReport;
  return 0;
}

function normalizeTripPayload(json) {
  return json?.data ?? json?.trip ?? json ?? null;
}

async function fetchTripForReport(tripId) {
  const id = encodeURIComponent(String(tripId ?? "").trim());
  if (!id) return null;
  const headers = await authHeaders();
  let withoutTrip = null;
  let assignedTrip = null;

  try {
    const res = await fetch(`${API_BASE}/trips-without-driver/${id}`, { headers });
    if (res.ok) {
      const json = await res.json().catch(() => ({}));
      withoutTrip = normalizeTripPayload(json);
    }
  } catch {
    /* optional */
  }

  if (!withoutTrip) {
    try {
      const res = await fetch(`${API_BASE}/trips/${id}`, { headers });
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        assignedTrip = normalizeTripPayload(json);
      }
    } catch {
      /* optional */
    }
  }

  return mergeTripRecordsForReport(withoutTrip, assignedTrip);
}

async function loadTripCache(tripIds) {
  const cache = new Map();
  const ids = [...tripIds].filter(Boolean);
  await Promise.all(
    ids.map(async (id) => {
      const trip = await fetchTripForReport(id);
      if (trip) cache.set(String(id), trip);
    }),
  );
  return cache;
}

async function enrichCustomersById(rows, tripCache, customerById, customersList) {
  const needIds = new Set();
  for (const row of rows) {
    if (row.customerPhone) continue;
    const trip = tripCache.get(String(row.tripId));
    const contact = resolveTripCustomerContact(trip);
    if (contact.customerId) needIds.add(contact.customerId);
    const name = isEmptyCustomer(row.customerName) ? contact.name : row.customerName;
    if (!contact.customerId && name && customersList?.length) {
      const cid = findCustomerIdByPassenger({ name, phone: contact.phone }, customersList);
      if (cid) needIds.add(cid);
    }
  }

  await Promise.all(
    [...needIds].map(async (cid) => {
      if (customerById.has(cid)) return;
      try {
        const c = await fetchCustomerDetails(cid);
        customerById.set(cid, c);
      } catch {
        const fromList = customersList?.find((x) => String(x.id) === String(cid));
        if (fromList) customerById.set(cid, fromList);
      }
    }),
  );

  return rows.map((row) => {
    const trip = tripCache.get(String(row.tripId));
    const contact = resolveTripCustomerContact(trip);
    let customerName = row.customerName;
    let customerPhone = row.customerPhone;

    if (contact.name) customerName = contact.name;
    if (contact.phone) customerPhone = contact.phone;

    let customerId = contact.customerId;
    if (!customerId && !isEmptyCustomer(customerName) && customersList?.length) {
      customerId = findCustomerIdByPassenger(
        { name: customerName, phone: customerPhone },
        customersList,
      );
    }

    if (!customerPhone && customerId) {
      const c = customerById.get(customerId)
        ?? customersList?.find((x) => String(x.id) === String(customerId));
      if (c?.phone) customerPhone = String(c.phone).trim();
      if (isEmptyCustomer(customerName) && c?.name) customerName = c.name;
    }

    return {
      ...row,
      customerName: isEmptyCustomer(customerName) ? "—" : customerName,
      customerPhone: customerPhone || "",
    };
  });
}

/**
 * تتبع التقرير:
 *   employee_name ↔ sale_id
 *   account_name  ↔ account_id
 * مع إكمال من سجل النشاط وطلبات الدفع عند غياب التتبع في التقرير.
 */
const PAYMENT_TRACKING_ACTIONS = new Set([
  "trip_payment_approved",
  "trip_payment",
  "payment_approved",
  "add_payment",
]);

function buildPaymentActorMaps(activityLogs = [], paymentRequests = []) {
  const byTripLatest = new Map();
  const byTripFallback = new Map();

  const consider = (tripId, salesId, accountId, ts, bucket, priority = 0) => {
    const tid = String(tripId ?? "").trim();
    const sid = String(salesId ?? "").trim();
    const aid = String(accountId ?? "").trim();
    if (!tid || !sid) return;
    const stamp = ts ? new Date(ts).getTime() : 0;
    const entry = { salesId: sid, accountId: aid, stamp, priority };
    const prev = bucket.get(tid);
    if (!prev || entry.priority < prev.priority || (entry.priority === prev.priority && stamp >= prev.stamp)) {
      bucket.set(tid, entry);
    }
  };

  const fallbackPriority = {
    trip_payment_approved: 1,
    trip_payment: 1,
    payment_approved: 1,
    add_payment: 1,
    create_trip: 2,
    trip_edit_approved: 3,
    driver_assignment: 4,
  };

  for (const log of activityLogs) {
    const action = String(log?.action_type ?? "").toLowerCase();
    const ts = log.created_at ?? log.updated_at;
    if (PAYMENT_TRACKING_ACTIONS.has(action)) {
      consider(
        log.trip_id,
        log.sales_id ?? log.sale_id,
        log.account_id,
        ts,
        byTripLatest,
        1,
      );
    }
    const salesId = log.sales_id ?? log.sale_id;
    if (salesId) {
      consider(
        log.trip_id,
        salesId,
        log.account_id,
        ts,
        byTripFallback,
        fallbackPriority[action] ?? 5,
      );
    }
  }

  for (const pr of paymentRequests) {
    if (String(pr?.status ?? "").toLowerCase() !== "approved") continue;
    consider(
      pr.trip_id,
      pr.sale_id ?? pr.sales_id,
      pr.account_id,
      pr.updated_at ?? pr.created_at,
      byTripLatest,
      1,
    );
    consider(
      pr.trip_id,
      pr.sale_id ?? pr.sales_id,
      pr.account_id,
      pr.updated_at ?? pr.created_at,
      byTripFallback,
      1,
    );
  }

  return { byTripLatest, byTripFallback };
}

async function fetchActivityLogsForReport() {
  try {
    const res = await fetch(`${API_BASE}/activity-logs`, { headers: await authHeaders() });
    if (!res.ok) return [];
    const json = await res.json().catch(() => ({}));
    return parseList(json);
  } catch {
    return [];
  }
}

function resolveAccountLabel(accountRef, accountsByKey) {
  const ref = safeScalarString(accountRef);
  if (!ref) return "";
  if (accountsByKey?.has(ref)) return accountsByKey.get(ref);
  if (/^\d+$/.test(ref) && accountsByKey?.has(String(Number(ref)))) {
    return accountsByKey.get(String(Number(ref)));
  }
  if (!isOpaqueActorOrAccountLabel(ref)) return ref;
  if (/^\d+$/.test(ref)) return `أكونت #${ref}`;
  return "";
}

function resolveTrackedEmployee(item, salesByKey) {
  const saleId = safeScalarString(
    item.employee_name
    ?? item.employeeName
    ?? item.sale_id
    ?? item.sales_id,
  );
  if (!saleId) return { name: "", lookupId: "" };

  const fromMap = resolveSalesDisplayName(saleId, salesByKey);
  if (fromMap) return { name: fromMap, lookupId: "" };

  if (isOpaqueActorOrAccountLabel(saleId) || !/[\u0600-\u06FF]/.test(saleId)) {
    return { name: "", lookupId: saleId };
  }
  return { name: saleId, lookupId: "" };
}

/** account_name / account_id في التقرير — مع تحويل المعرّف إلى اسم */
function resolveTrackedAccount(item, accountsByKey) {
  const fromStrict = resolvePaymentRecordAccountName(item, accountsByKey);
  if (fromStrict) return fromStrict;

  const accountRef = safeScalarString(
    item.account_name
    ?? item.accountName
    ?? item.account_id
    ?? item.platform_account_id,
  );
  return resolveAccountLabel(accountRef, accountsByKey);
}

function enrichRowFromPaymentTracking(row, actorMaps, salesByKey, accountsByKey) {
  let employeeName = row.employeeName;
  let account = row.account;
  let lookupId = row.employeeLookupId;

  const applyActor = (actor) => {
    if (!actor) return;
    if (!employeeName && actor.salesId) {
      employeeName = resolveSalesDisplayName(actor.salesId, salesByKey) || "";
      if (!employeeName) lookupId = actor.salesId;
    }
    if (!account && actor.accountId) {
      account = resolveAccountLabel(actor.accountId, accountsByKey);
    }
  };

  applyActor(actorMaps.byTripLatest.get(String(row.tripId)));
  applyActor(actorMaps.byTripFallback.get(String(row.tripId)));

  return {
    ...row,
    employeeName,
    employeeLookupId: employeeName ? "" : (lookupId || row.employeeLookupId),
    account,
  };
}

function buildAccountsNameByKey(accounts) {
  const map = new Map();
  for (const acc of accounts ?? []) {
    const name = safeScalarString(acc?.name);
    if (!name) continue;
    if (acc.id != null) map.set(String(acc.id), name);
    const num = safeScalarString(acc.account_number);
    if (num) map.set(num, name);
    map.set(name, name);
  }
  return map;
}

function isEmptyCustomer(value) {
  const s = safeScalarString(value);
  return !s || s === "—";
}

/** صف واحد من GET /api/payments/report — employee_name=sale_id ، account_name=account_id */
export function normalizePaymentReportRow(item, index = 0, salesByKey = null, accountsByKey = null) {
  const tripId = item.trip_id ?? item.tripId;
  const employee = salesByKey
    ? resolveTrackedEmployee(item, salesByKey)
    : { name: "", lookupId: safeScalarString(item.employee_name ?? item.employeeName) };

  return {
    id: item.id ?? `${tripId ?? "row"}-${index}`,
    tripId: tripId != null ? String(tripId) : "",
    tripLabel: safeScalarString(item.trip_route ?? item.route ?? item.from_to) || "—",
    driverName: safeScalarString(item.driver_name ?? item.driverName) || "—",
    driverPhone: safeScalarString(item.driver_phone ?? item.driverPhone),
    customerName: safeScalarString(item.customer_name ?? item.customerName),
    customerPhone: safeScalarString(item.customer_phone ?? item.customerPhone),
    employeeName: employee.name && !isOpaqueActorOrAccountLabel(employee.name) ? employee.name : "",
    employeeLookupId: employee.lookupId,
    account: resolveTrackedAccount(item, accountsByKey),
    dueDate: safeScalarString(item.due_date ?? item.dueDate),
    commission: parseMoney(item.commission),
    paid: parseMoney(item.paid),
    remaining: parseMoney(item.remaining),
  };
}

async function enrichMissingEmployeeNames(rows, salesByKey) {
  const pending = [
    ...new Set(
      rows
        .filter((r) => !r.employeeName && r.employeeLookupId)
        .map((r) => r.employeeLookupId),
    ),
  ];
  if (!pending.length) return rows;

  await Promise.all(
    pending.map(async (id) => {
      if (salesByKey.has(id)) return;
      try {
        const sale = await fetchSalesById(id);
        const name = safeScalarString(sale?.name ?? sale?.full_name);
        if (name) salesByKey.set(id, name);
      } catch {
        /* ignore */
      }
    }),
  );

  return rows.map((row) => {
    if (row.employeeName) return row;
    const name = resolveSalesDisplayName(row.employeeLookupId, salesByKey);
    return { ...row, employeeName: name || "" };
  });
}

/** يكمّل العميل/العمولة/الاستحقاق من الرحلة — بدون تغيير employee/account عن التتبع */
async function enrichReportRows(rows, { tripCache }) {
  return rows.map((row) => {
    const trip = tripCache.get(String(row.tripId));
    const historyPay = trip ? matchTripHistoryPayment(trip, row.paid) : null;

    const contact = resolveTripCustomerContact(trip);
    let customerName = row.customerName;
    let customerPhone = row.customerPhone;
    if (trip) {
      if (contact.name) customerName = contact.name;
      else if (isEmptyCustomer(customerName)) customerName = "";
      if (contact.phone) customerPhone = contact.phone;
    } else if (isEmptyCustomer(customerName) || !customerPhone) {
      if (contact.name) customerName = contact.name;
      if (contact.phone) customerPhone = contact.phone;
    }

    const dueDate = safeScalarString(
      historyPay?.next_payment_date
      ?? row.dueDate,
    );

    const commission = resolveDisplayCommission(row, trip, historyPay);

    return {
      ...row,
      customerName: isEmptyCustomer(customerName) ? "—" : customerName,
      customerPhone: customerPhone || "",
      dueDate: dueDate || "",
      commission,
    };
  });
}

/** GET /api/payments/report — employee_name=sale_id ، account_name=account_id */
export async function fetchPaymentsReport() {
  const [res, salesList, accountsList, customersList, activityLogs, paymentRequests] =
    await Promise.all([
      fetch(`${API_BASE}/payments/report`, { headers: await authHeaders() }),
      fetchSalesList().catch(() => []),
      fetchPlatformAccounts().catch(() => []),
      fetchCustomersList().catch(() => []),
      fetchActivityLogsForReport(),
      fetchPaymentRequests().catch(() => []),
    ]);

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      json?.message
      ?? json?.error
      ?? `فشل تحميل تقرير المراجعات (${res.status})`;
    throw new Error(msg);
  }

  const salesByKey = buildSalesNameByKey(salesList);
  const accountsByKey = buildAccountsNameByKey(accountsList);
  const actorMaps = buildPaymentActorMaps(activityLogs, paymentRequests);

  let rows = parseList(json).map((item, index) =>
    normalizePaymentReportRow(item, index, salesByKey, accountsByKey),
  );
  rows = rows.map((row) =>
    enrichRowFromPaymentTracking(row, actorMaps, salesByKey, accountsByKey),
  );
  rows = await enrichMissingEmployeeNames(rows, salesByKey);
  const tripIds = new Set(rows.map((r) => r.tripId).filter(Boolean));
  const tripCache = await loadTripCache(tripIds);
  rows = await enrichReportRows(rows, { tripCache });
  const customerById = new Map();
  rows = await enrichCustomersById(rows, tripCache, customerById, customersList);
  return rows.map(({ employeeLookupId: _drop, ...rest }) => rest);
}
