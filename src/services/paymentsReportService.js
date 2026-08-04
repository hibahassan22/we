import { getIdToken } from "./authService.js";
import { resolvePaymentApprovedBy } from "../lib/paymentRequestDisplay.jsx";
import { fetchPlatformAccounts } from "./platformAccountsService.js";
import { fetchPaymentRequests } from "./paymentRequestService.js";
import {
  buildSalesNameByKey,
  fetchSalesById,
  fetchSalesList,
  resolveSalesDisplayName,
} from "./salesService.js";
import {
  fetchTripById,
  fetchTripWithoutDriverById,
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

function buildAccountsNameByKey(accounts) {
  const map = new Map();
  for (const acc of accounts ?? []) {
    const name = safeScalarString(acc?.name);
    if (!name) continue;
    if (acc.id != null) map.set(String(acc.id), name);
    const num = safeScalarString(acc.account_number);
    if (num) map.set(num, name);
  }
  return map;
}

function paymentAmount(p) {
  return Number(p?.paid_amount ?? p?.amount_paid ?? p?.amount ?? 0);
}

function matchPaymentToRow(row, payments) {
  const tid = String(row.tripId ?? "");
  if (!tid) return null;
  const paid = row.paid;
  const sameTrip = payments.filter((p) => String(p.trip_id ?? p.tripId) === tid);
  if (!sameTrip.length) return null;

  const exact = sameTrip.find((p) => Math.abs(paymentAmount(p) - paid) < 0.02);
  if (exact) return exact;

  return sameTrip.sort((a, b) => {
    const ta = new Date(a.approved_at ?? a.updated_at ?? a.created_at ?? 0).getTime();
    const tb = new Date(b.approved_at ?? b.updated_at ?? b.created_at ?? 0).getTime();
    return tb - ta;
  })[0];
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

async function fetchTripForReport(tripId) {
  const id = String(tripId ?? "").trim();
  if (!id) return null;
  let withoutTrip = null;
  let assignedTrip = null;
  try {
    withoutTrip = await fetchTripWithoutDriverById(id);
  } catch {
    /* optional */
  }
  try {
    assignedTrip = await fetchTripById(id);
  } catch {
    /* optional */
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

function accountLabelFromPayment(payment, accountsByKey) {
  if (!payment) return "";
  const direct = safeScalarString(
    payment.account_name
    ?? payment.platform_account_name
    ?? payment.account?.name,
  );
  if (direct) return direct;
  const aid = payment.account_id ?? payment.platform_account_id ?? payment.account?.id;
  if (aid != null) {
    const fromMap = accountsByKey.get(String(aid));
    if (fromMap) return fromMap;
  }
  const acctNum = safeScalarString(payment.from_account ?? payment.account_number);
  if (acctNum && accountsByKey.get(acctNum)) return accountsByKey.get(acctNum);
  return acctNum;
}

function approverFromPayment(payment, salesByKey) {
  if (!payment) return "";
  const approved = resolvePaymentApprovedBy(payment);
  const created = safeScalarString(
    payment.created_by_name
    ?? payment.sales_name
    ?? payment.employee_name,
  );
  const raw = safeScalarString(approved) || created;
  return resolveSalesDisplayName(raw, salesByKey) || raw;
}

function pickEmployeeReference(item) {
  const idField =
    item.employee_id
    ?? item.sales_id
    ?? item.user_id
    ?? item.created_by_id
    ?? item.approved_by_id;
  const idStr = safeScalarString(idField);
  if (idStr) return idStr;
  return safeScalarString(item.employee_name ?? item.employeeName);
}

function resolveEmployeeFromItem(item, salesByKey) {
  const explicit =
    item.employee_display_name
    ?? item.sales_name
    ?? item.created_by_name
    ?? item.performed_by_name
    ?? item.approved_by_name;
  const explicitStr = safeScalarString(explicit);
  if (explicitStr) {
    const fromExplicit = resolveSalesDisplayName(explicitStr, salesByKey);
    if (fromExplicit) return { name: fromExplicit, lookupId: "" };
    if (/[\u0600-\u06FF]/.test(explicitStr)) return { name: explicitStr, lookupId: "" };
  }

  const ref = pickEmployeeReference(item);
  const resolved = resolveSalesDisplayName(ref, salesByKey);
  if (resolved) return { name: resolved, lookupId: "" };

  const rawName = safeScalarString(item.employee_name ?? item.employeeName);
  if (rawName) {
    const fromRaw = resolveSalesDisplayName(rawName, salesByKey);
    if (fromRaw) return { name: fromRaw, lookupId: "" };
    if (/[\u0600-\u06FF]/.test(rawName)) return { name: rawName, lookupId: "" };
    return { name: "", lookupId: rawName };
  }

  return { name: "", lookupId: ref || "" };
}

function isEmptyCustomer(value) {
  const s = safeScalarString(value);
  return !s || s === "—";
}

/** صف واحد من GET /api/payments/report */
export function normalizePaymentReportRow(item, index = 0, salesByKey = null) {
  const tripId = item.trip_id ?? item.tripId;
  const employee = salesByKey
    ? resolveEmployeeFromItem(item, salesByKey)
    : { name: safeScalarString(item.employee_name ?? item.employeeName), lookupId: "" };

  return {
    id: item.id ?? `${tripId ?? "row"}-${index}`,
    tripId: tripId != null ? String(tripId) : "",
    tripLabel: safeScalarString(item.trip_route ?? item.route ?? item.from_to) || "—",
    driverName: safeScalarString(item.driver_name ?? item.driverName) || "—",
    driverPhone: safeScalarString(item.driver_phone ?? item.driverPhone),
    customerName: safeScalarString(item.customer_name ?? item.customerName) || "—",
    customerPhone: safeScalarString(item.customer_phone ?? item.customerPhone),
    employeeName: employee.name,
    employeeLookupId: employee.lookupId,
    account: safeScalarString(item.account_name ?? item.accountName ?? item.account),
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

async function enrichReportRows(rows, { salesByKey, accountsByKey, payments, tripCache }) {
  return rows.map((row) => {
    const paymentReq = matchPaymentToRow(row, payments);
    const trip = tripCache.get(String(row.tripId));
    const historyPay = trip ? matchTripHistoryPayment(trip, row.paid) : null;

    const contact = resolveTripCustomerContact(trip);
    let customerName = row.customerName;
    let customerPhone = row.customerPhone;
    if (trip) {
      if (contact.name) customerName = contact.name;
      if (contact.phone) customerPhone = contact.phone;
    } else if (isEmptyCustomer(customerName) || !customerPhone) {
      if (contact.name) customerName = contact.name;
      if (contact.phone) customerPhone = contact.phone;
    }

    let employeeName = row.employeeName;
    if (!employeeName) {
      employeeName =
        approverFromPayment(paymentReq, salesByKey)
        || safeScalarString(
          historyPay?.approved_by_name
          ?? historyPay?.created_by_name
          ?? historyPay?.sales_name,
        );
      if (employeeName) {
        employeeName = resolveSalesDisplayName(employeeName, salesByKey) || employeeName;
      }
    }

    let account = row.account;
    if (!account) {
      account =
        accountLabelFromPayment(paymentReq, accountsByKey)
        || safeScalarString(
          historyPay?.account_name
          ?? historyPay?.from_account
          ?? historyPay?.platform_account_name,
        );
    }

    let dueDate = row.dueDate;
    if (!dueDate) {
      dueDate = safeScalarString(
        paymentReq?.next_payment_date
        ?? historyPay?.next_payment_date,
      );
    }

    let commission = row.commission;
    if (trip) {
      const tripCommission = resolveTripCommissionAmount(trip);
      if (tripCommission != null) commission = tripCommission;
    }

    return {
      ...row,
      customerName: customerName || "—",
      customerPhone: customerPhone || "",
      employeeName: employeeName || "",
      account: account || "",
      dueDate: dueDate || "",
      commission,
    };
  });
}

/** GET /api/payments/report */
export async function fetchPaymentsReport() {
  const [res, salesList, accounts, paymentsApproved, paymentsAll, customersList] = await Promise.all([
    fetch(`${API_BASE}/payments/report`, { headers: await authHeaders() }),
    fetchSalesList().catch(() => []),
    fetchPlatformAccounts().catch(() => []),
    fetchPaymentRequests({ status: "approved" }).catch(() => []),
    fetchPaymentRequests().catch(() => []),
    fetchCustomersList().catch(() => []),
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
  const accountsByKey = buildAccountsNameByKey(accounts);
  const paymentById = new Map();
  for (const p of [...paymentsApproved, ...paymentsAll]) {
    const key = String(p.id ?? `${p.trip_id}-${paymentAmount(p)}`);
    if (!paymentById.has(key)) paymentById.set(key, p);
  }
  const payments = [...paymentById.values()];

  let rows = parseList(json).map((item, index) =>
    normalizePaymentReportRow(item, index, salesByKey),
  );
  rows = await enrichMissingEmployeeNames(rows, salesByKey);
  const tripIds = new Set(rows.map((r) => r.tripId).filter(Boolean));
  const tripCache = await loadTripCache(tripIds);
  rows = await enrichReportRows(rows, { salesByKey, accountsByKey, payments, tripCache });
  const customerById = new Map();
  rows = await enrichCustomersById(rows, tripCache, customerById, customersList);
  return rows.map(({ employeeLookupId: _drop, ...rest }) => rest);
}
