import { mapChatUserAliases } from "../lib/tripChatUserId.js";
import { getIdToken } from "./authService.js";
import { trackedFetch } from "../lib/trackedApi.js";
import { ROLES } from "../lib/roles.js";
import { resolveApiRoleId } from "../lib/roleUtils.js";
import {
  rememberSalePassword,
  forgetSalePassword,
  extractSalePassword,
  getRememberedSalePassword,
} from "../lib/salePasswordStore.js";

export { rememberSalePassword, forgetSalePassword, extractSalePassword, getRememberedSalePassword };

const API_BASE = "/api";

async function salesHeaders(json = false) {
  const token = await getIdToken();
  const h = { Accept: "application/json" };
  if (token) h["Authorization"] = `Bearer ${token}`;
  if (json) h["Content-Type"] = "application/json";
  return h;
}

/** أدوار مرتبطة بسجل /api/sales (للتوافق مع نماذج قديمة) */
export const SALES_LINKED_ROLES = new Set([ROLES.SUPPORT]);

export function isSalesLinkedRole(role) {
  return SALES_LINKED_ROLES.has(role);
}

async function parseResponse(res) {
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }

  if (!res.ok) {
    throw new Error(formatSalesApiError(data, text, res.status));
  }
  return data;
}

export function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

/** رسالة عربية واضحة لأخطاء الـ API (بما فيها البريد المكرر) */
export function formatSalesApiError(data, rawText = "", status = 0) {
  const blob = `${data?.message ?? ""} ${rawText}`.toLowerCase();

  if (
    blob.includes("duplicate entry") ||
    blob.includes("sales_email_unique") ||
    blob.includes("1062")
  ) {
    const emailMatch = blob.match(/['"]([^'"]+@[^'"]+)['"]/);
    const email = emailMatch?.[1];
    return email
      ? `البريد الإلكتروني «${email}» مسجّل مسبقاً — استخدم بريداً آخر أو عدّل الموظف الحالي`
      : "البريد الإلكتروني مسجّل مسبقاً — استخدم بريداً آخر";
  }

  if (data?.errors?.email) {
    return Array.isArray(data.errors.email)
      ? data.errors.email.join("، ")
      : String(data.errors.email);
  }

  if (data?.message) return data.message;
  if (data?.errors) return Object.values(data.errors).flat().join("، ");
  return `خطأ ${status || ""}`.trim();
}

export function findSalesByEmail(salesList, email, excludeId = null) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  return (
    salesList.find((s) => {
      if (excludeId && String(s.id) === String(excludeId)) return false;
      return normalizeEmail(s.email) === normalized;
    }) ?? null
  );
}

/** يطابق id الجلسة أو uid أو البريد مع سجل /api/sales — للحقول assigned_to / sales_ids */
export function resolveSalesRecordId(salesList, reference) {
  if (reference == null || reference === "") return null;
  const str = String(reference).trim();
  const list = Array.isArray(salesList) ? salesList : [];
  const match = list.find((s) => {
    if (String(s.id) === str) return true;
    if (String(s.uid ?? s.user_id ?? s.sales_id ?? "") === str) return true;
    const email = String(s.email ?? "").toLowerCase();
    if (email && str.includes("@") && email === str.toLowerCase()) return true;
    return false;
  });
  if (match?.id != null && String(match.id) !== "") {
    return String(match.id);
  }
  return /^\d+$/.test(str) ? str : null;
}

/** خريطة معرّف موظف (id / uid / …) → الاسم المعروض */
export function buildSalesNameByKey(salesList) {
  const map = new Map();
  for (const sale of salesList ?? []) {
    if (!sale || typeof sale !== "object") continue;
    const name = String(sale.name ?? sale.full_name ?? sale.fullName ?? "").trim();
    if (!name) continue;
    if (sale.id != null && sale.id !== "") {
      mapChatUserAliases(map, sale.id, name);
    }
    for (const key of [
      sale.id,
      sale.uid,
      sale.user_id,
      sale.sales_id,
      sale.sale_id,
      sale.firebase_uid,
      sale.chat_user_id,
      sale.sender_id,
    ]) {
      if (key != null && key !== "") map.set(String(key), name);
    }
    const email = String(sale.email ?? "").trim().toLowerCase();
    if (email) map.set(email, name);
  }
  return map;
}

function hasArabicChars(value) {
  return /[\u0600-\u06FF]/.test(String(value ?? ""));
}

/** يحوّل employee_name أو معرّف موظف إلى اسم — أو يُرجع فارغاً إن كان معرّفاً غير معروف */
export function resolveSalesDisplayName(reference, salesByKey) {
  const raw = String(reference ?? "").trim();
  if (!raw) return "";
  const fromMap = salesByKey?.get(raw);
  if (fromMap) return fromMap;
  if (hasArabicChars(raw)) return raw;
  return "";
}

/** استخراج account_id من سجل موظف المبيعات */
export function extractSaleAccountId(sale) {
  if (!sale || typeof sale !== "object") return null;
  const raw =
    sale.account_id
    ?? sale.accounts_id
    ?? sale.platform_account_id
    ?? sale.accountId
    ?? sale.account?.id
    ?? sale.platform_account?.id
    ?? null;
  if (raw == null || raw === "") return null;
  return String(raw);
}

function normalizeSaleRecord(sale) {
  if (!sale || typeof sale !== "object") return null;
  const password = extractSalePassword(sale);
  if (password && sale?.id) rememberSalePassword(sale.id, password);
  const accountId = extractSaleAccountId(sale);
  return {
    ...sale,
    password,
    ...(accountId ? { account_id: accountId } : {}),
  };
}

/** يكمّل account_id من ربط account-sales لو مش موجود في سجل الـ sale */
export async function enrichSaleWithAccountId(sale) {
  const normalized = normalizeSaleRecord(sale);
  if (!normalized?.id) return normalized;
  if (extractSaleAccountId(normalized)) return normalized;

  try {
    const { fetchAccountSales } = await import("./platformAccountsService.js");
    const links = await fetchAccountSales(null, { skipTracking: true });
    const sid = String(normalized.id).trim();
    const hit = (Array.isArray(links) ? links : []).find(
      (row) => String(row?.sale_id ?? "").trim() === sid && row?.account_id != null && row?.account_id !== "",
    );
    if (!hit) return normalized;
    return {
      ...normalized,
      account_id: String(hit.account_id),
    };
  } catch {
    return normalized;
  }
}

/** GET /api/sales — كل موظفي المبيعات / خدمة العملاء */
export async function fetchSalesList({ withAccounts = true } = {}) {
  const res = await fetch(`${API_BASE}/sales`, { headers: await salesHeaders() });
  const data = await parseResponse(res);
  const list = Array.isArray(data) ? data : data?.data ?? data?.sales ?? [];
  const normalized = (Array.isArray(list) ? list : []).map((sale) => normalizeSaleRecord(sale));

  if (!withAccounts) return normalized;

  try {
    const { fetchAccountSales } = await import("./platformAccountsService.js");
    const links = await fetchAccountSales(null, { skipTracking: true });
    const accountBySaleId = new Map();
    for (const row of Array.isArray(links) ? links : []) {
      const sid = String(row?.sale_id ?? "").trim();
      const aid = row?.account_id;
      if (!sid || aid == null || aid === "") continue;
      if (!accountBySaleId.has(sid)) accountBySaleId.set(sid, String(aid));
    }

    return normalized.map((sale) => {
      const sid = String(sale?.id ?? "").trim();
      const fromSale = extractSaleAccountId(sale);
      const fromLink = accountBySaleId.get(sid);
      const accountId = fromSale || fromLink || null;
      if (!accountId) return sale;
      return { ...sale, account_id: accountId };
    });
  } catch {
    return normalized;
  }
}

/** GET /api/sales/{id} — مع fallback لو الـ API مفيش show */
export async function fetchSalesById(id) {
  const salesId = String(id ?? "").trim();
  if (!salesId) throw new Error("معرّف الموظف غير صالح");

  try {
    const res = await fetch(`${API_BASE}/sales/${encodeURIComponent(salesId)}`, {
      headers: await salesHeaders(),
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { message: text };
    }

    const msg = String(data?.message ?? text ?? "");
    const showBroken =
      !res.ok
      || /undefined method.*show|Call to undefined method/i.test(msg);

    if (!showBroken) {
      // أحياناً الـ API يرجع السجل مباشرة بدون غلاف
      const sale =
        data?.sale
        ?? (data?.data && !Array.isArray(data.data) ? data.data : null)
        ?? (data?.id ? data : null);
      if (sale?.id) {
        return enrichSaleWithAccountId(normalizeSaleRecord(sale));
      }
    }
  } catch {
    /* fallback below */
  }

  // fallback: من قائمة /api/sales
  const list = await fetchSalesList();
  const found = (Array.isArray(list) ? list : []).find(
    (s) => String(s.id ?? "").trim() === salesId,
  );
  if (!found) {
    throw new Error("تعذّر تحميل بيانات الموظف");
  }
  return enrichSaleWithAccountId(found);
}

/** تحويل سجل /api/sales لشكل مستخدم في الواجهة */
export function salesRecordToUser(sale) {
  const id = String(sale.id ?? "");
  const role =
    sale.role_id != null && sale.role_id !== ""
      ? String(sale.role_id)
      : "";
  const accountId = extractSaleAccountId(sale);
  return {
    uid: id,
    id,
    fullName: sale.name ?? "",
    email: sale.email ?? "",
    phone: sale.phone ?? "",
    password: extractSalePassword(sale),
    role,
    status: sale.status ?? "active",
    accountId,
    account_id: accountId,
    department: "",
    permissions: [],
    createdAt: sale.created_at ?? null,
    target: sale.target ?? sale.main_target ?? null,
    fromSalesApi: true,
    salesRecord: sale,
  };
}

export function generateSalesId() {
  const suffix = Math.random().toString(36).slice(2, 8);
  return `abc${suffix}${Date.now().toString(36).slice(-3)}`;
}

export function filterSalesUsers(users, { search = "", role = "", status = "" } = {}) {
  let list = users;
  const term = search.trim().toLowerCase();
  if (term) {
    list = list.filter(
      (u) =>
        u.fullName?.toLowerCase().includes(term) ||
        u.email?.toLowerCase().includes(term) ||
        String(u.phone ?? "").includes(term) ||
        String(u.uid ?? u.id ?? "").includes(term)
    );
  }
  if (role) list = list.filter((u) => u.role === role);
  if (status) list = list.filter((u) => u.status === status);
  return list;
}

/** @deprecated استخدم filterSalesUsers */
export function filterMergedUsers(users, filters) {
  return filterSalesUsers(users, filters);
}

/** POST /api/sales — نفس شكل Postman: id, name, phone, role_id, email */
export async function createSalesRecord({ id, name, phone = "", email, password, role_id }) {
  const salesId = String(id);
  const parsedRoleId = resolveApiRoleId(role_id);
  if (!parsedRoleId) {
    throw new Error("يجب اختيار دور صالح من القائمة");
  }

  const body = {
    id: salesId,
    name: String(name).trim(),
    phone: String(phone ?? "").trim(),
    role_id: parsedRoleId,
    email: String(email).trim().toLowerCase(),
  };
  if (password) body.password = String(password);

  const res = await trackedFetch(`${API_BASE}/sales`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await parseResponse(res);
  if (password) rememberSalePassword(salesId, password);
  return data;
}

/** DELETE /api/sales/{id} */
export async function deleteSalesRecord(id) {
  const salesId = String(id ?? "").trim();
  const res = await trackedFetch(`${API_BASE}/sales/${encodeURIComponent(salesId)}`, {
    method: "DELETE",
    headers: await salesHeaders(),
  });
  if (res.status === 204 || res.status === 200) {
    forgetSalePassword(salesId);
    return true;
  }
  const data = await parseResponse(res);
  forgetSalePassword(salesId);
  return data;
}

/** PUT /api/sales/{id} */
export async function updateSalesRecord(id, { name, phone, email, role_id, password }) {
  const salesId = String(id);
  const body = {};
  if (name !== undefined) body.name = String(name).trim();
  if (phone !== undefined) body.phone = String(phone ?? "").trim();
  if (email !== undefined) body.email = String(email).trim().toLowerCase();
  if (password) body.password = String(password);

  if (role_id != null && role_id !== "") {
    const parsedRoleId = resolveApiRoleId(role_id);
    if (!parsedRoleId) throw new Error("يجب اختيار دور صالح من القائمة");
    body.role_id = parsedRoleId;
  }

  const res = await trackedFetch(`${API_BASE}/sales/${encodeURIComponent(salesId)}`, {
    method: "PUT",
    headers: await salesHeaders(true),
    body: JSON.stringify(body),
  });
  const data = await parseResponse(res);
  if (password) rememberSalePassword(salesId, password);
  return data;
}

/** إنشاء أو تحديث سجل المبيعات حسب uid */
export async function syncSalesRecord(uid, { name, phone, email }) {
  try {
    return await updateSalesRecord(uid, { name, phone, email });
  } catch {
    return createSalesRecord({ id: uid, name, phone, email });
  }
}
