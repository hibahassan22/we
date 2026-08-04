import { fetchSalesById } from "../services/salesService.js";
import { fetchAccountUsers } from "../services/platformAccountsService.js";
import { withoutDriverStatusToArabic } from "./tripWithoutStatus.js";
import { refundMethodLabel } from "./refundMethods.js";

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
  payer_type: "نوع الدافع",
  account_id: "حساب المنصة",
  assigned_to: "موظف مبيعات إضافي",
  sales_id: "موظف المبيعات",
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
};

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
      salesFromLookup && !/^موظف #\d+$/.test(salesFromLookup) ? salesFromLookup : null,
    ) ?? "—"
  );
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
  "account_id",
  "assigned_to",
  "sales_id",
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
  "notes",
];

function registerSaleRecord(map, sale) {
  if (!sale || typeof sale !== "object") return;
  const name = String(sale.name ?? sale.full_name ?? sale.fullName ?? "").trim();
  if (!name) return;
  for (const key of [sale.id, sale.sale_id, sale.sales_id, sale.user_id, sale.uid]) {
    if (key != null && key !== "") map.set(String(key), name);
  }
}

function isPlaceholderSalesLabel(label) {
  return !label || /^موظف #\d+$/.test(String(label));
}

export function isTripAssignDriverEdit(item) {
  const reqType = String(item?.request_type ?? "").toLowerCase();
  if (reqType === "driver_assignment") return true;
  const ch = item?.changes;
  return Boolean(
    ch && typeof ch === "object" && !Array.isArray(ch)
    && (ch.driver_id != null || ch.amount_paid != null || ch.paid_amount != null),
  );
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
  for (const key of ["assigned_to", "sales_id"]) {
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
    const id = String(a.id ?? "");
    if (!id) continue;
    const label = a.name ?? a.account_name ?? `حساب #${id}`;
    accountsById.set(id, label);
  }

  return { salesById, driversByKey, banksById, accountsById };
}

/** يكمّل أسماء الموظفين من /api/sales/{id} وأعضاء الأكونت */
export async function enrichApprovalLookups(editList = [], lookups) {
  if (!lookups?.salesById) return lookups;
  const { salesById } = lookups;
  const accountUsersCache = new Map();

  const saleIds = new Set();
  const accountPairs = [];
  for (const item of editList) {
    const ch = item?.changes;
    if (item?.sales_id != null && item.sales_id !== "") {
      saleIds.add(String(item.sales_id));
    }
    collectSalesIdsFromChanges(ch).forEach((id) => saleIds.add(id));
    if (ch?.account_id != null && ch?.assigned_to != null && ch.assigned_to !== "") {
      accountPairs.push({
        accountId: String(ch.account_id),
        assignedTo: String(ch.assigned_to),
      });
    }
  }

  await Promise.all(
    [...saleIds].map(async (id) => {
      if (!isPlaceholderSalesLabel(salesById.get(id))) return;
      try {
        const sale = await fetchSalesById(id);
        registerSaleRecord(salesById, sale);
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
            || String(u.id ?? "") === assignedTo
            || String(u.user_id ?? "") === assignedTo,
        );
        const name = row?.name ?? row?.sale?.name ?? row?.sale_name ?? row?.full_name;
        if (name) {
          const trimmed = String(name).trim();
          salesById.set(assignedTo, trimmed);
          if (row?.sale_id) salesById.set(String(row.sale_id), trimmed);
          return;
        }
        if (row?.sale_id) {
          const sale = await fetchSalesById(row.sale_id);
          registerSaleRecord(salesById, sale);
        }
      } catch {
        /* ignore */
      }
    }),
  );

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

  if (k === "assigned_to" || k === "sales_id") {
    const id = String(value);
    return lookups?.salesById?.get(id) ?? `موظف #${id}`;
  }

  if (k === "account_id") {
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
  return APPROVAL_FIELD_LABELS[key] ?? APPROVAL_FIELD_LABELS[String(key).toLowerCase()] ?? key;
}

function shouldSkipField(key, rawValue) {
  if (SKIP_WHEN_EMPTY.has(String(key).toLowerCase()) && rawEmpty(rawValue)) return true;
  return false;
}

function mapChangeRow(key, fromRaw, toRaw, lookups) {
  if (shouldSkipField(key, fromRaw) && shouldSkipField(key, toRaw)) return null;
  const from = formatApprovalChangeValue(key, fromRaw, lookups);
  const to = formatApprovalChangeValue(key, toRaw, lookups);
  if (from === "—" && to === "—") return null;
  return { label: fieldLabel(key), from, to };
}

export function buildApprovalChanges(item, lookups = null) {
  const ch = item.changes;
  if (ch && typeof ch === "object" && !Array.isArray(ch)) {
    let rows = Object.entries(ch)
      .map(([key, val]) => {
        if (shouldSkipField(key, val)) return null;
        if (val && typeof val === "object" && ("old_value" in val || "new_value" in val)) {
          return mapChangeRow(
            key,
            val.old_value ?? val.old,
            val.new_value ?? val.new,
            lookups,
          );
        }
        return mapChangeRow(key, null, val, lookups);
      })
      .filter(Boolean);
    if (isTripAssignDriverEdit(item)) {
      rows = sortAssignDetailRows(rows);
    }
    return rows;
  }

  if (Array.isArray(item.changes) && item.changes.length) {
    return item.changes
      .map((row) => {
        const key = row.field || row.key || row.label;
        return mapChangeRow(
          key,
          row.from ?? row.old ?? row.old_value,
          row.to ?? row.new ?? row.new_value,
          lookups,
        );
      })
      .filter(Boolean);
  }

  const oldVals = item.old_values ?? item.old_data ?? item.before ?? item.original ?? {};
  const newVals = item.new_values ?? item.new_data ?? item.after ?? item.requested ?? item.changes_data ?? {};

  if (typeof oldVals === "object" && typeof newVals === "object" && !Array.isArray(oldVals)) {
    const keys = [...new Set([...Object.keys(oldVals), ...Object.keys(newVals)])];
    return keys
      .map((k) => mapChangeRow(k, oldVals[k], newVals[k], lookups))
      .filter((row) => row && (row.from !== row.to || row.from === "—"));
  }

  if (item.change_summary) {
    return [{ label: "ملخص التعديل", from: "—", to: String(item.change_summary) }];
  }

  return [];
}
