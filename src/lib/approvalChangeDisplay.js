import { fetchSalesById } from "../services/salesService.js";
import { fetchAccountUsers, fetchPlatformAccounts } from "../services/platformAccountsService.js";
import { withoutDriverStatusToArabic } from "./tripWithoutStatus.js";
import { refundMethodLabel } from "./refundMethods.js";
import { normalizeMediaUrl } from "./driverMedia.js";

const PAYMENT_RECEIVER_LABELS = {
  company: "حساب الشركة",
  wallet: "محفظة / رصيد",
  other: "طرف خارجي",
};

const PAYMENT_TYPE_LABELS = {
  broker_commission: "عمولة وسيط",
  refund: "استرداد",
};

const PAYMENT_TRANSFER_LABELS = {
  bank_transfer: "تحويل بنكي",
  cash: "كاش",
  payment_gateway: "بوابة دفع",
};

const ACCOUNT_SIDE_LABELS = {
  company: "الشركة",
  driver: "السائق",
  wallet: "المحفظة",
};

export const APPROVAL_FIELD_LABELS = {
  driver_id: "السائق",
  driver: "السائق",
  driver_name: "السائق",
  from: "من",
  to: "إلى",
  city: "المدينة",
  city_id: "المدينة",
  price: "سعر الرحلة",
  trip_price: "سعر الرحلة",
  total_price: "إجمالي الرحلة",
  our_commission: "عمولة الشركة",
  amount_paid: "المبلغ المدفوع",
  paid_amount: "المبلغ المدفوع",
  payer_type: "نوع الدافع",
  account_id: "أكونت المنصة (تتبع)",
  assigned_to: "موظف مبيعات إضافي",
  account_to: "أكونت الموظف الإضافي",
  sales_id: "موظف المبيعات",
  sale_id: "الموظف",
  sales_ids: "موظفو المبيعات",
  receiver_type: "نوع المستلم",
  transfer_method: "طريقة التحويل",
  payment_date: "تاريخ الدفع",
  sender_name: "اسم المرسل",
  receiver_name: "اسم المستلم",
  from_account: "من حساب",
  to_account: "إلى حساب",
  bank_id: "البنك",
  bank_name: "البنك",
  receiver_account_number: "رقم حساب المستلم",
  payment_type: "نوع الدفعة",
  trip_edit_request_id: "طلب تعديل مرتبط",
  next_payment_date: "تاريخ الدفعة القادمة",
  next_payment_amount: "مبلغ الدفعة القادمة",
  is_settlement: "تسوية",
  employee_id: "الشخص",
  performed_by_id: "الشخص",
  performed_by: "الشخص",
  transfer_image: "صورة التحويل",
  transfer_image_url: "صورة التحويل",
  date_from: "تاريخ البداية",
  date_to: "تاريخ النهاية",
  time_from: "وقت المغادرة",
  time_to: "وقت الوصول",
  departure_time: "وقت المغادرة",
  arrival_time: "وقت الوصول",
  trip_type: "نوع الرحلة",
  subscription_type: "نوع الاشتراك",
  commission: "العمولة",
  remaining: "المتبقي",
  customer_name: "اسم العميل",
  customer_phone: "هاتف العميل",
  phone: "رقم الهاتف",
  status: "حالة الرحلة",
  notes: "ملاحظات",
  description: "الوصف",
  trip_total: "إجمالي الرحلة",
  broker_commission: "عمولة الوسيط",
  broker_name: "الوسيط",
  broker_id: "الوسيط",
  amount: "المبلغ",
  transferred_amount: "المبلغ المحوّل",
  wallet_balance: "رصيد المحفظة",
  trip_status: "حالة الرحلة",
  refund_method: "طريقة الاسترداد",
  refund_amount: "مبلغ الاسترداد",
  gender: "الجنس",
  nationality: "الجنسية",
  operation_days: "أيام التشغيل",
  banking_status: "الحالة البنكية",
  trip_date: "تاريخ الرحلة",
  return_time: "وقت العودة",
  route_type: "نوع المسار",
  route_direction: "اتجاه المسار",
  trip_notes: "ملاحظات الرحلة",
  cancel_reason: "سبب الإلغاء",
  cancel_by: "ملغي بواسطة",
  cancel_date: "تاريخ الإلغاء",
  trip_days_count: "عدد أيام الرحلة",
  passengers_count: "عدد الركاب",
  assisted_by: "بمساعدة",
  commission_transfer_date: "تاريخ التحويل",
  account_number: "رقم الحساب",
  iban: "الآيبان",
  refund_to_wallet: "استرداد للمحفظة",
  wallet_refund_amount: "مبلغ استرداد المحفظة",
  collected_amount: "المبلغ المحصّل",
  new_commission: "العمولة الجديدة",
  driver_banking_status: "الحالة البنكية",
};

/** حقول تتبع لا تُعرض كـ «تغيير» */
const TRACKING_CHANGE_KEYS = new Set([
  "sale_id",
  "sales_id",
  "sales_ids",
  "account_id",
  "employee_id",
  "performed_by_id",
  "performed_by",
  "created_by_id",
  "user_id",
  "_method",
  "password",
  "token",
]);

const GENDER_LABELS = {
  male: "ذكر",
  female: "أنثى",
  m: "ذكر",
  f: "أنثى",
};

export const REQUEST_SOURCE_LABELS = {
  dashboard: "لوحة التحكم",
  admin: "لوحة الإدارة",
  web: "الموقع",
  mobile: "تطبيق الجوال",
  app: "تطبيق الجوال",
  api: "النظام",
  support: "خدمة العملاء",
  sales: "المبيعات",
  drivo: "دريفو",
};

export const REQUEST_TYPE_LABELS = {
  driver_assignment: "إسناد سائق",
  trip_edit: "تعديل رحلة",
  edit_trip: "تعديل رحلة",
  refund: "طلب استرداد",
  driver_refund: "طلب استرداد رصيد سائق",
  driver_refund_request: "طلب استرداد رصيد سائق",
  broker_withdraw: "سحب عمولة وسيط",
  passenger_add: "إضافة راكب",
  passenger_delete: "حذف راكب",
};

function firstNonEmpty(...vals) {
  for (const v of vals) {
    if (v == null) continue;
    const s = String(v).trim();
    if (s !== "" && s !== "—") return s;
  }
  return null;
}

/** اسم من قدّم الطلب (موظف / مستخدم) */
export function resolveRequestSubmitter(item, lookups = null) {
  if (!item || typeof item !== "object") return "—";

  for (const key of ["sale_id", "sales_id", "employee_id", "created_by_id", "user_id"]) {
    const id = item[key];
    if (id == null || id === "") continue;
    const fromMap = lookups?.salesById?.get(String(id));
    if (fromMap && !isPlaceholderSalesLabel(fromMap)) return fromMap;
    if (lookups) {
      const viaFmt = formatApprovalChangeValue("sales_id", id, lookups);
      if (viaFmt && !isPlaceholderSalesLabel(viaFmt)) return viaFmt;
    }
  }

  const salesFromLookup =
    item.sales_id != null && lookups
      ? formatApprovalChangeValue("sales_id", item.sales_id, lookups)
      : null;
  const createdByObj = item.created_by && typeof item.created_by === "object" ? item.created_by : null;
  const userObj = item.user && typeof item.user === "object" ? item.user : null;
  const saleObj = item.sale && typeof item.sale === "object" ? item.sale : null;

  return (
    firstNonEmpty(
      item.sales_name,
      item.created_by_name,
      item.added_by_name,
      item.requested_by_name,
      item.submitted_by_name,
      typeof item.submitted_by === "string" ? item.submitted_by : null,
      typeof item.requested_by === "string" ? item.requested_by : null,
      item.user_name,
      userObj?.name,
      userObj?.full_name,
      createdByObj?.name,
      createdByObj?.full_name,
      item.employee_name,
      saleObj?.name,
      item.sales?.name,
      Array.isArray(item.sales) ? item.sales.map((s) => s?.name).filter(Boolean).join("، ") : null,
      salesFromLookup && !/^موظف #/.test(salesFromLookup) ? salesFromLookup : null,
    ) ?? "—"
  );
}

/** مقدّم طلب تعديل/إسناد — يقرأ sale_id من الطلب أو من changes */
export function resolveTripEditSubmitter(item, lookups = null) {
  if (!item || typeof item !== "object") return "—";
  const ch =
    item.changes && typeof item.changes === "object" && !Array.isArray(item.changes)
      ? item.changes
      : {};
  const merged = {
    ...item,
    sale_id: item.sale_id ?? ch.sale_id ?? ch.sales_id,
    sales_id: item.sales_id ?? ch.sales_id ?? ch.sale_id,
    employee_name: item.employee_name ?? ch.employee_name,
  };
  const name = resolveRequestSubmitter(merged, lookups);
  if (name && name !== "—" && !/^موظف #/.test(String(name))) return name;
  return "—";
}

/** أكونت المنصة لمقدّم الطلب — من الطلب أو من ربط الموظف بالأكونت */
export function resolveRequestSubmitterAccount(item, lookups = null) {
  if (!item || typeof item !== "object") return null;
  const ch = parseApprovalChangesObject(item.changes);
  const requestData =
    item.request_data && typeof item.request_data === "object" && !Array.isArray(item.request_data)
      ? item.request_data
      : {};

  const direct = firstNonEmpty(
    item.account_name,
    item.platform_account_name,
    typeof item.account === "string" ? item.account : null,
    item.account && typeof item.account === "object"
      ? item.account.name ?? item.account.account_name
      : null,
    ch.account_name,
    ch.platform_account_name,
    requestData.account_name,
  );
  if (direct) return String(direct).trim();

  const aid = firstNonEmpty(
    item.account_id,
    item.platform_account_id,
    item.accounts_id,
    ch.account_id,
    ch.platform_account_id,
    requestData.account_id,
    item.account && typeof item.account === "object" ? item.account.id ?? item.account.account_id : null,
  );
  if (aid != null && aid !== "") {
    const id = String(aid).trim();
    const fromMap = lookups?.accountsById?.get(id);
    if (fromMap && String(fromMap).trim()) return String(fromMap).trim();
    return `أكونت #${id}`;
  }

  const saleIds = [
    item.sale_id,
    item.sales_id,
    item.employee_id,
    item.created_by_id,
    item.user_id,
    item.performed_by_id,
    item.added_by_id,
    ch.sale_id,
    ch.sales_id,
    ch.employee_id,
    ch.performed_by_id,
    requestData.sale_id,
    requestData.sales_id,
  ];
  for (const sid of saleIds) {
    if (sid == null || sid === "") continue;
    const acc = lookups?.saleToAccountName?.get(String(sid).trim());
    if (acc) return acc;
  }

  return null;
}

/** مصدر الطلب — عربي فقط */
export function resolveRequestSourceLabel(raw) {
  if (raw == null || raw === "" || raw === "—") return null;
  const s = String(raw).trim();
  const k = s.toLowerCase();
  if (REQUEST_SOURCE_LABELS[k]) return REQUEST_SOURCE_LABELS[k];
  if (/[\u0600-\u06FF]/.test(s)) return s;
  return null;
}

export function requestTypeArabicLabel(requestType) {
  const k = String(requestType ?? "").toLowerCase();
  if (!k) return null;
  return REQUEST_TYPE_LABELS[k] ?? null;
}

const MONEY_KEYS = new Set([
  "price",
  "trip_price",
  "total_price",
  "our_commission",
  "amount_paid",
  "amount",
  "commission",
  "remaining",
  "broker_commission",
  "trip_total",
  "next_payment_amount",
  "transferred_amount",
  "wallet_balance",
]);

const SKIP_WHEN_EMPTY = new Set([
  "payer_type",
  "payment_type",
  "trip_edit_request_id",
  "sender_name",
  "receiver_name",
]);

const ASSIGN_DETAIL_ORDER = [
  "driver_id",
  "total_price",
  "our_commission",
  "amount_paid",
  "paid_amount",
  "account_id",
  "assigned_to",
  "sales_id",
  "sale_id",
  "sales_ids",
  "receiver_type",
  "transfer_method",
  "payment_date",
  "from_account",
  "to_account",
  "bank_id",
  "receiver_account_number",
  "next_payment_date",
  "next_payment_amount",
  "is_settlement",
  "employee_id",
  "performed_by_id",
  "transfer_image",
  "notes",
];

function registerAccountRecord(map, account) {
  if (!account || typeof account !== "object") return;
  const label = String(account.name ?? account.account_name ?? "").trim();
  if (!label) return;
  for (const key of [account.id, account.account_id, account.account_number, account.phone]) {
    if (key != null && key !== "") map.set(String(key), label);
  }
}

function registerSaleAccountMapping(saleToAccountName, accountsById, sale, accountIdOverride = null) {
  if (!saleToAccountName || !sale) return;
  const aid = String(
    accountIdOverride
    ?? sale.account_id
    ?? sale.accounts_id
    ?? sale.platform_account_id
    ?? sale.accountId
    ?? sale.account?.id
    ?? sale.platform_account?.id
    ?? "",
  ).trim();
  if (!aid) return;
  const label =
    accountsById?.get(aid)
    || String(sale.account_name ?? sale.platform_account_name ?? sale.account?.name ?? "").trim()
    || `أكونت #${aid}`;
  for (const key of [
    sale.id,
    sale.uid,
    sale.user_id,
    sale.sales_id,
    sale.sale_id,
    sale.firebase_uid,
    sale.email,
  ]) {
    if (key == null || key === "") continue;
    saleToAccountName.set(String(key).trim(), label);
  }
}

function parseApprovalChangesObject(raw) {
  let cur = raw;
  // قد يُحفظ changes كـ JSON مزدوج التشفير
  for (let i = 0; i < 3; i += 1) {
    if (typeof cur !== "string") break;
    const trimmed = cur.trim();
    if (!trimmed) return {};
    try {
      cur = JSON.parse(trimmed);
    } catch {
      return {};
    }
  }
  if (!cur) return {};
  if (Array.isArray(cur)) return {};
  if (typeof cur !== "object") return {};
  // أحياناً التغييرات داخل data / fields / values
  if (cur.changes && typeof cur.changes === "object" && !Array.isArray(cur.changes)) {
    return parseApprovalChangesObject(cur.changes);
  }
  if (cur.fields && typeof cur.fields === "object" && !Array.isArray(cur.fields)) {
    return cur.fields;
  }
  if (cur.values && typeof cur.values === "object" && !Array.isArray(cur.values)) {
    return cur.values;
  }
  return cur;
}

function extractChangesObject(item) {
  if (!item || typeof item !== "object") return {};
  const candidates = [
    item.changes,
    item.request_data,
    item.payload,
    item.data,
    item.edit_data,
    item.requested_changes,
  ];
  for (const raw of candidates) {
    const parsed = parseApprovalChangesObject(raw);
    if (parsed && Object.keys(parsed).length) return parsed;
  }
  return {};
}

function formatAdditionalEmployeeLine(ch, lookups) {
  const assignedRaw = ch?.assigned_to;
  const accountRaw = ch?.account_to;
  const person = assignedRaw
    ? formatApprovalChangeValue("assigned_to", assignedRaw, lookups)
    : "—";
  const account = accountRaw
    ? formatApprovalChangeValue("account_to", accountRaw, lookups)
    : "—";

  if (person !== "—" && account !== "—") return `${person} — ${account}`;
  if (person !== "—") return person;
  if (account !== "—") return account;
  return "—";
}

function mapAdditionalEmployeeRow(item, lookups) {
  const ch = item?.changes ?? {};
  const to = formatAdditionalEmployeeLine(ch, lookups);
  if (to === "—") return null;
  return { label: fieldLabel("assigned_to"), from: "—", to };
}

function registerSaleRecord(map, sale) {
  if (!sale || typeof sale !== "object") return;
  const name = String(sale.name ?? sale.full_name ?? sale.fullName ?? "").trim();
  if (!name) return;
  for (const key of [sale.id, sale.sale_id, sale.sales_id, sale.user_id, sale.uid]) {
    if (key != null && key !== "") map.set(String(key), name);
  }
}

function isPlaceholderSalesLabel(label) {
  const s = String(label ?? "");
  if (!s) return true;
  return /^موظف #/.test(s);
}

export function isTripAssignDriverEdit(item) {
  const reqType = String(item?.request_type ?? "").toLowerCase();
  if (reqType === "driver_assignment") return true;
  const ch = extractChangesObject(item);
  // إسناد فعلي: فيه سائق جديد — مش مجرد دفعة/حالة فيها مبلغ
  return Boolean(ch.driver_id != null && ch.driver_id !== "");
}

function sortAssignDetailRows(rows) {
  const orderIndex = new Map(
    ASSIGN_DETAIL_ORDER.map((key, index) => [fieldLabel(key), index]),
  );
  return [...rows].sort((a, b) => {
    const ia = orderIndex.get(a.label) ?? 500;
    const ib = orderIndex.get(b.label) ?? 500;
    return ia - ib;
  });
}

function collectSalesIdsFromChanges(ch) {
  const ids = new Set();
  if (!ch || typeof ch !== "object" || Array.isArray(ch)) return ids;
  for (const key of ["assigned_to", "sales_id", "sale_id", "employee_id", "performed_by_id"]) {
    if (ch[key] != null && ch[key] !== "") ids.add(String(ch[key]));
  }
  if (Array.isArray(ch.sales_ids)) {
    ch.sales_ids.forEach((id) => {
      if (id != null && id !== "") ids.add(String(id));
    });
  }
  return ids;
}

function fmtMoney(v) {
  if (v == null || v === "") return "—";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : String(v);
}

function rawEmpty(val) {
  return val === null || val === undefined || val === "";
}

export function buildApprovalLookups({ sales = [], drivers = [], banks = [], accounts = [] } = {}) {
  const salesById = new Map();
  for (const s of sales) {
    registerSaleRecord(salesById, s);
    const id = String(s.id ?? s.sale_id ?? "");
    if (id && !salesById.has(id)) {
      salesById.set(id, s.name ?? s.fullName ?? s.full_name ?? `موظف #${id}`);
    }
  }

  const driversByKey = new Map();
  for (const d of drivers) {
    const name =
      [d.name, d.last_name].filter(Boolean).join(" ").trim() ||
      d.full_name ||
      d.phone ||
      "سائق";
    for (const key of [d.id, d.user_id, d.firebase_uid, d.uid, d.driver_id]) {
      if (key != null && key !== "") driversByKey.set(String(key), name);
    }
  }

  const banksById = new Map();
  for (const b of banks) {
    const id = String(b.id ?? "");
    if (!id) continue;
    const label = b.bank_name ?? b.name ?? `بنك #${id}`;
    banksById.set(id, label);
  }

  const accountsById = new Map();
  for (const a of accounts) {
    registerAccountRecord(accountsById, a);
  }

  const saleToAccountName = new Map();
  for (const s of sales) {
    registerSaleAccountMapping(saleToAccountName, accountsById, s);
  }

  return { salesById, driversByKey, banksById, accountsById, saleToAccountName };
}

/** يكمّل أسماء الموظفين من /api/sales/{id} وأعضاء الأكونت + ربط sale→account */
export async function enrichApprovalLookups(editList = [], lookups) {
  if (!lookups?.salesById) return lookups;
  const { salesById, accountsById } = lookups;
  if (!lookups.saleToAccountName) lookups.saleToAccountName = new Map();
  const { saleToAccountName } = lookups;
  const accountUsersCache = new Map();

  const saleIds = new Set();
  const accountPairs = [];
  const accountIdsToResolve = new Set();
  for (const item of editList) {
    const ch = parseApprovalChangesObject(item?.changes);
    if (item?.sales_id != null && item.sales_id !== "") {
      saleIds.add(String(item.sales_id));
    }
    if (item?.sale_id != null && item.sale_id !== "") {
      saleIds.add(String(item.sale_id));
    }
    collectSalesIdsFromChanges(ch).forEach((id) => saleIds.add(id));
    if (item?.account_id != null && item.account_id !== "") {
      accountIdsToResolve.add(String(item.account_id));
    }
    if (ch?.account_id != null && ch.account_id !== "") {
      accountIdsToResolve.add(String(ch.account_id));
    }
    if (ch?.account_id != null && ch?.assigned_to != null && ch.assigned_to !== "") {
      accountPairs.push({
        accountId: String(ch.account_id),
        assignedTo: String(ch.assigned_to),
      });
    }
    if (ch?.account_to != null && ch.account_to !== "") {
      const accId = String(ch.account_to);
      accountIdsToResolve.add(accId);
      if (ch?.assigned_to != null && ch.assigned_to !== "") {
        accountPairs.push({
          accountId: accId,
          assignedTo: String(ch.assigned_to),
        });
      }
    }
  }

  await Promise.all(
    [...saleIds].map(async (id) => {
      if (!isPlaceholderSalesLabel(salesById.get(id)) && saleToAccountName.has(id)) return;
      try {
        const sale = await fetchSalesById(id);
        registerSaleRecord(salesById, sale);
        registerSaleAccountMapping(saleToAccountName, accountsById, sale);
        const aid = sale?.account_id ?? sale?.platform_account_id;
        if (aid != null && aid !== "") accountIdsToResolve.add(String(aid));
      } catch {
        /* ignore */
      }
    }),
  );

  const seenPairs = new Set();
  await Promise.all(
    accountPairs.map(async ({ accountId, assignedTo }) => {
      const pairKey = `${accountId}:${assignedTo}`;
      if (seenPairs.has(pairKey)) return;
      seenPairs.add(pairKey);
      if (!isPlaceholderSalesLabel(salesById.get(assignedTo))) return;
      try {
        let users = accountUsersCache.get(accountId);
        if (!users) {
          users = await fetchAccountUsers(accountId);
          accountUsersCache.set(accountId, users);
        }
        const row = users.find(
          (u) =>
            String(u.sale_id ?? "") === assignedTo
            || String(u.uid ?? u.user_id ?? "") === assignedTo
            || String(u.id ?? "") === assignedTo
            || String(u.user_id ?? "") === assignedTo,
        );
        const name = row?.name ?? row?.sale?.name ?? row?.sale_name ?? row?.full_name;
        if (name) {
          const trimmed = String(name).trim();
          salesById.set(assignedTo, trimmed);
          if (row?.sale_id) salesById.set(String(row.sale_id), trimmed);
          if (row?.uid) salesById.set(String(row.uid), trimmed);
          registerSaleAccountMapping(saleToAccountName, accountsById, {
            id: assignedTo,
            sale_id: row?.sale_id,
            uid: row?.uid,
            account_id: accountId,
          }, accountId);
          return;
        }
        if (row?.sale_id) {
          const sale = await fetchSalesById(row.sale_id);
          registerSaleRecord(salesById, sale);
          registerSaleAccountMapping(saleToAccountName, accountsById, sale, accountId);
        }
      } catch {
        /* ignore */
      }
    }),
  );

  // املأ sale→account من كل روابط account-sales للموظفين الظاهرين في الطلبات
  const missingSaleAccount = [...saleIds].filter((id) => !saleToAccountName.has(id));
  if (missingSaleAccount.length) {
    try {
      const { fetchAccountSales } = await import("../services/platformAccountsService.js");
      const links = await fetchAccountSales();
      for (const row of Array.isArray(links) ? links : []) {
        const sid = String(row?.sale_id ?? "").trim();
        const aid = row?.account_id;
        if (!sid || aid == null || aid === "") continue;
        accountIdsToResolve.add(String(aid));
        registerSaleAccountMapping(saleToAccountName, accountsById, { id: sid, sale_id: sid }, String(aid));
      }
    } catch {
      /* ignore */
    }
  }

  const needsAccountNames = [...accountIdsToResolve].some((id) => {
    const label = accountsById.get(id);
    return !label || /^حساب #/.test(label);
  });
  if (needsAccountNames || [...saleToAccountName.values()].some((v) => /^أكونت #/.test(String(v)))) {
    try {
      const allAccounts = await fetchPlatformAccounts();
      for (const acc of allAccounts) {
        registerAccountRecord(accountsById, acc);
      }
      // أعد تسمية sale→account بأسماء الأكونتات بعد التحميل
      for (const [sid, label] of [...saleToAccountName.entries()]) {
        const m = String(label).match(/^أكونت #(.+)$/);
        if (!m) continue;
        const named = accountsById.get(m[1]);
        if (named) saleToAccountName.set(sid, named);
      }
    } catch {
      /* ignore */
    }
  }

  return lookups;
}

/** يكمّل أسماء مقدّمي طلبات الدفعة من sale_id / sales_id وأكونتاتهم */
export async function enrichPaymentRequestLookups(paymentList = [], lookups) {
  if (!lookups?.salesById) return lookups;
  const { salesById, accountsById } = lookups;
  if (!lookups.saleToAccountName) lookups.saleToAccountName = new Map();
  const { saleToAccountName } = lookups;

  const saleIds = new Set();
  const accountIds = new Set();
  for (const item of paymentList) {
    if (!item || typeof item !== "object") continue;
    for (const key of ["sale_id", "sales_id", "employee_id", "created_by_id", "user_id", "performed_by_id"]) {
      const id = item[key];
      if (id != null && id !== "") saleIds.add(String(id));
    }
    const aid = item.account_id ?? item.platform_account_id;
    if (aid != null && aid !== "") accountIds.add(String(aid));
  }

  await Promise.all(
    [...saleIds].map(async (id) => {
      if (!isPlaceholderSalesLabel(salesById.get(id)) && saleToAccountName.has(id)) return;
      try {
        const sale = await fetchSalesById(id);
        registerSaleRecord(salesById, sale);
        registerSaleAccountMapping(saleToAccountName, accountsById, sale);
        const aid = sale?.account_id ?? sale?.platform_account_id;
        if (aid != null && aid !== "") accountIds.add(String(aid));
      } catch {
        /* ignore */
      }
    }),
  );

  const missingSaleAccount = [...saleIds].filter((id) => !saleToAccountName.has(id));
  if (missingSaleAccount.length) {
    try {
      const { fetchAccountSales } = await import("../services/platformAccountsService.js");
      const links = await fetchAccountSales();
      for (const row of Array.isArray(links) ? links : []) {
        const sid = String(row?.sale_id ?? "").trim();
        const aid = row?.account_id;
        if (!sid || aid == null || aid === "") continue;
        accountIds.add(String(aid));
        registerSaleAccountMapping(saleToAccountName, accountsById, { id: sid, sale_id: sid }, String(aid));
      }
    } catch {
      /* ignore */
    }
  }

  if (
    accountsById
    && (
      [...accountIds].some((id) => !accountsById.get(id) || /^حساب #/.test(accountsById.get(id)))
      || [...saleToAccountName.values()].some((v) => /^أكونت #/.test(String(v)))
    )
  ) {
    try {
      const allAccounts = await fetchPlatformAccounts();
      for (const acc of allAccounts) {
        registerAccountRecord(accountsById, acc);
      }
      for (const [sid, label] of [...saleToAccountName.entries()]) {
        const m = String(label).match(/^أكونت #(.+)$/);
        if (!m) continue;
        const named = accountsById.get(m[1]);
        if (named) saleToAccountName.set(sid, named);
      }
    } catch {
      /* ignore */
    }
  }

  return lookups;
}

function formatEnum(key, value) {
  const v = String(value ?? "").toLowerCase();
  if (key === "receiver_type") return PAYMENT_RECEIVER_LABELS[v] ?? value;
  if (key === "transfer_method") return PAYMENT_TRANSFER_LABELS[v] ?? value;
  if (key === "payment_type") return PAYMENT_TYPE_LABELS[v] ?? value;
  if (key === "from_account" || key === "to_account") {
    return ACCOUNT_SIDE_LABELS[v] ?? value;
  }
  if (key === "is_settlement") {
    const settled = value === 1 || value === "1" || value === true;
    return settled ? "نعم" : "لا";
  }
  if (key === "gender") {
    const g = GENDER_LABELS[String(value).toLowerCase()];
    if (g) return g;
  }
  if (key === "banking_status") {
    const m = {
      active: "نشط",
      pending: "معلق",
      verified: "موثّق",
      rejected: "مرفوض",
    };
    const b = m[String(value).toLowerCase()];
    if (b) return b;
  }
  return null;
}

export function formatApprovalChangeValue(key, value, lookups) {
  if (rawEmpty(value)) return "—";
  const k = String(key).toLowerCase();

  if (Array.isArray(value)) {
    if (k === "sales_ids") {
      const names = value.map((id) => {
        const idStr = String(id);
        return lookups?.salesById?.get(idStr) ?? `موظف #${idStr}`;
      });
      return names.length ? names.join("، ") : "—";
    }
    return value.map(String).join("، ");
  }

  const enumLabel = formatEnum(k, value);
  if (enumLabel != null) return String(enumLabel);

  if (k === "driver_id" || k === "driver" || k === "driver_name") {
    const s = String(value);
    const fromMap = lookups?.driversByKey?.get(s);
    if (fromMap) return fromMap;
    if (/^\d+$/.test(s)) return `سائق #${s}`;
    return s;
  }

  if (k === "assigned_to" || k === "sales_id" || k === "sale_id"
    || k === "employee_id" || k === "performed_by_id" || k === "performed_by"
    || k === "created_by_id" || k === "user_id") {
    const id = String(value);
    const name = lookups?.salesById?.get(id);
    if (name && !isPlaceholderSalesLabel(name)) return name;
    // لو القيمة أصلاً اسم مش id
    if (!/^[a-z0-9_-]{8,}$/i.test(id) && !/^\d+$/.test(id)) return id;
    return "—";
  }

  if (k === "transfer_image" || k === "transfer_image_url") {
    const raw = String(value ?? "").trim();
    if (!raw) return "—";
    return normalizeMediaUrl(raw) || raw;
  }

  if (k === "account_id" || k === "account_to") {
    const id = String(value);
    return lookups?.accountsById?.get(id) ?? `حساب #${id}`;
  }

  if (k === "bank_id") {
    const id = String(value);
    return lookups?.banksById?.get(id) ?? `بنك #${id}`;
  }

  if (k === "broker_id") {
    const id = String(value);
    return lookups?.brokersById?.get(id) ?? `وسيط #${id}`;
  }

  if (k === "status" || k === "trip_status") {
    const ar = withoutDriverStatusToArabic(value);
    if (ar) return ar;
    const lower = String(value).toLowerCase();
    const known = {
      offered: "معروضة",
      active: "نشط",
      suspended: "معلقة",
    };
    if (known[lower]) return known[lower];
    if (/[\u0600-\u06FF]/.test(String(value))) return String(value);
  }

  if (k === "refund_method") {
    const label = refundMethodLabel(value);
    if (label) return label;
  }

  if (MONEY_KEYS.has(k)) {
    return `${fmtMoney(value)} ر.س`;
  }

  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function fieldLabel(key) {
  const k = String(key ?? "");
  const mapped = APPROVAL_FIELD_LABELS[k] ?? APPROVAL_FIELD_LABELS[k.toLowerCase()];
  if (mapped) return mapped;
  if (TRACKING_CHANGE_KEYS.has(k.toLowerCase())) return "";
  // مفتاح إنجليزي غير معروف — نعرضه بشكل مقروء بدل إخفاء الصف بالكامل
  if (/^[a-z][a-z0-9_]*$/i.test(k)) {
    return k.replace(/_/g, " ");
  }
  return k;
}

function isNestedChangeValue(val) {
  return Boolean(
    val
    && typeof val === "object"
    && !Array.isArray(val)
    && (
      "old_value" in val
      || "new_value" in val
      || "old" in val
      || "new" in val
      || "from" in val
      || "to" in val
      || "before" in val
      || "after" in val
    ),
  );
}

function nestedChangePair(val) {
  return {
    from: val.old_value ?? val.old ?? val.from ?? val.before ?? null,
    to: val.new_value ?? val.new ?? val.to ?? val.after ?? null,
  };
}

function salesIdsEquivalent(a, b, lookups) {
  if (rawEmpty(a) || rawEmpty(b)) return false;
  if (String(a) === String(b)) return true;
  const nameA = formatApprovalChangeValue("sale_id", a, lookups);
  const nameB = formatApprovalChangeValue("sale_id", b, lookups);
  return (
    nameA !== "—"
    && nameB !== "—"
    && nameA === nameB
    && !isPlaceholderSalesLabel(nameA)
  );
}

/** حقول تتبع / تكرار — لا تُعرض في بطاقة إسناد السائق */
function shouldSkipAssignDetailField(key, val, item, lookups) {
  const k = String(key).toLowerCase();
  const ch = extractChangesObject(item);

  if (TRACKING_CHANGE_KEYS.has(k)) {
    return true;
  }

  // نفس الشخص مرتين — نعرض employee_id فقط كـ «الشخص»
  if (k === "performed_by_id" || k === "performed_by") {
    const other = ch.employee_id ?? ch.sale_id ?? ch.sales_id;
    if (other != null && other !== "" && String(other) === String(val)) return true;
  }

  if (k === "amount_paid" && ch.paid_amount != null && ch.paid_amount !== "") {
    return true;
  }
  if (k === "paid_amount" && ch.amount_paid != null && ch.amount_paid !== "") {
    return true;
  }

  // المدفوع صفر → لا نعرض «حساب الشركة» كنوع مستلم
  if (k === "receiver_type") {
    const paid = Number(ch.paid_amount ?? ch.amount_paid ?? item?.paid_amount ?? 0);
    const paidOk = Number.isFinite(paid) ? paid : 0;
    const receiver = String(val ?? "").toLowerCase().trim();
    const isCompany =
      receiver === "company"
      || receiver === "حساب الشركة"
      || receiver === "حسابنا";
    if (paidOk <= 0 && isCompany) return true;
  }

  if (k === "account_to" && rawEmpty(val)) return true;

  if (k === "assigned_to") {
    if (!rawEmpty(ch.account_to)) return true;
    const submitterId =
      item?.sale_id ?? item?.sales_id ?? ch.sale_id ?? ch.sales_id;
    if (submitterId != null && salesIdsEquivalent(val, submitterId, lookups)) {
      return true;
    }
    const assignedName = formatApprovalChangeValue("assigned_to", val, lookups);
    const submitterName = resolveTripEditSubmitter(item, lookups);
    if (
      assignedName !== "—"
      && submitterName !== "—"
      && assignedName === submitterName
    ) {
      return true;
    }
  }

  return false;
}

function shouldSkipField(key, rawValue) {
  const k = String(key ?? "").toLowerCase();
  if (TRACKING_CHANGE_KEYS.has(k)) return true;
  if (SKIP_WHEN_EMPTY.has(k) && rawEmpty(rawValue)) return true;
  return false;
}

function mapChangeRow(key, fromRaw, toRaw, lookups) {
  if (shouldSkipField(key, fromRaw) && shouldSkipField(key, toRaw)) return null;
  const label = fieldLabel(key);
  if (!label) return null;
  const from = formatApprovalChangeValue(key, fromRaw, lookups);
  const to = formatApprovalChangeValue(key, toRaw, lookups);
  if (from === "—" && to === "—") return null;
  const isImage = ["transfer_image", "transfer_image_url"].includes(String(key).toLowerCase());
  return { label, from, to, isImage, fieldKey: String(key).toLowerCase() };
}

export function buildApprovalChanges(item, lookups = null) {
  const ch = extractChangesObject(item);
  if (ch && Object.keys(ch).length) {
    // مرّر changes محلولة للـ helpers اللي بتقرأ item.changes
    const normalizedItem = item?.changes === ch ? item : { ...item, changes: ch };
    let rows = Object.entries(ch)
      .map(([key, val]) => {
        const keyLower = String(key).toLowerCase();
        if (TRACKING_CHANGE_KEYS.has(keyLower)) return null;

        if (isTripAssignDriverEdit(normalizedItem) && keyLower === "account_to") {
          if (shouldSkipAssignDetailField(key, val, normalizedItem, lookups)) return null;
          return mapAdditionalEmployeeRow(normalizedItem, lookups);
        }
        if (isTripAssignDriverEdit(normalizedItem) && shouldSkipAssignDetailField(key, val, normalizedItem, lookups)) {
          return null;
        }
        if (shouldSkipField(key, val)) return null;

        if (isNestedChangeValue(val)) {
          const pair = nestedChangePair(val);
          return mapChangeRow(key, pair.from, pair.to, lookups);
        }
        return mapChangeRow(key, null, val, lookups);
      })
      .filter(Boolean);
    if (isTripAssignDriverEdit(normalizedItem)) {
      rows = sortAssignDetailRows(rows);
    }
    if (rows.length) return rows;
  }

  if (Array.isArray(item?.changes) && item.changes.length) {
    const rows = item.changes
      .map((row) => {
        if (typeof row === "string") {
          return { label: "التعديل", from: "—", to: row, isImage: false, fieldKey: "note" };
        }
        const key = row.field || row.key || row.label || row.name;
        return mapChangeRow(
          key,
          row.from ?? row.old ?? row.old_value ?? row.before,
          row.to ?? row.new ?? row.new_value ?? row.after,
          lookups,
        );
      })
      .filter(Boolean);
    if (rows.length) return rows;
  }

  const oldVals = parseApprovalChangesObject(
    item?.old_values ?? item?.old_data ?? item?.before ?? item?.original ?? {},
  );
  const newVals = parseApprovalChangesObject(
    item?.new_values ?? item?.new_data ?? item?.after ?? item?.requested ?? item?.changes_data ?? {},
  );

  if (Object.keys(oldVals).length || Object.keys(newVals).length) {
    const keys = [...new Set([...Object.keys(oldVals), ...Object.keys(newVals)])];
    const rows = keys
      .map((k) => mapChangeRow(k, oldVals[k], newVals[k], lookups))
      .filter((row) => row && (row.from !== row.to || row.from === "—"));
    if (rows.length) return rows;
  }

  if (item?.change_summary) {
    return [{ label: "ملخص التعديل", from: "—", to: String(item.change_summary), isImage: false, fieldKey: "summary" }];
  }

  const typeLabel = requestTypeArabicLabel(item?.request_type);
  if (typeLabel) {
    return [{ label: "نوع الطلب", from: "—", to: typeLabel, isImage: false, fieldKey: "request_type" }];
  }

  return [];
}
