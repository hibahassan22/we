import { getIdToken } from "./authService.js";
import { fetchRolePermissionLinks, syncRolePermissions } from "./permissionService.js";
import { trackedFetch } from "../lib/trackedApi.js";

const API_BASE = "/api";

async function authHeaders(json = false) {
  const token = await getIdToken();
  const h = { Accept: "application/json" };
  if (token) h["Authorization"] = `Bearer ${token}`;
  if (json) h["Content-Type"] = "application/json";
  return h;
}

async function parseResponse(res) {
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }
  if (!res.ok) throw new Error(data?.message || `HTTP ${res.status}`);
  return data;
}

function normalizeRole(apiRole, permissionLinks = []) {
  const rolePerms = permissionLinks
    .filter((rp) => String(rp.role_id) === String(apiRole.id))
    .map((rp) => rp.permission ?? { id: rp.permission_id })
    .filter(Boolean);

  return {
    id: apiRole.id,
    name: apiRole.role_name ?? apiRole.name ?? "",
    description: apiRole.description ?? "",
    createdAt: apiRole.created_at ?? apiRole.createdAt,
    updatedAt: apiRole.updated_at ?? apiRole.updatedAt,
    permissions: rolePerms,
    permissionIds: rolePerms.map((p) => p.id),
  };
}

function normalizeRoleName(name) {
  return String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
}

const ADMIN_ROLE_NAMES = new Set([
  "admin",
  "administrator",
  "super admin",
  "superadmin",
  "ادمن",
  "ادمين",
  "مدير النظام",
  "مدير نظام",
  "مدير النظام الرئيسي",
]);

const CUSTOMER_MANAGER_ROLE_NAMES = new Set([
  "مدير العملاء",
  "مدير عملاء",
  "customer manager",
  "customers manager",
]);

/** مدير خدمة العملاء — قوائم كاملة + دخول من /sales/login بدون account_id */
const CUSTOMER_SERVICE_MANAGER_ROLE_NAMES = new Set([
  "مدير خدمه العملاء",
  "مدير خدمه العملا",
  "مدير خدمة العملاء",
  "مدير خدمه عملاء",
  "customer service manager",
  "cs manager",
]);

/** دور «مدير» — قوائم عامة (رحلات / سائقين / عملاء) مثل الأدمن ومدير العملاء */
const GENERAL_MANAGER_ROLE_NAMES = new Set([
  "مدير",
  "manager",
  "general manager",
]);

/** يستخرج id/name الدور من كائن sale أو role */
export function roleHintFromSale(saleOrRole) {
  if (!saleOrRole) return null;
  const nested =
    saleOrRole.role && typeof saleOrRole.role === "object" ? saleOrRole.role : null;
  const fromRoleFields =
    saleOrRole.role_name
    ?? nested?.role_name
    ?? nested?.name
    ?? (typeof saleOrRole.role === "string" ? saleOrRole.role : "")
    ?? saleOrRole.roleLabel
    ?? "";
  // كائن دور خام (مش sale) — يجوز استخدام name
  const isPlainRole =
    saleOrRole.role_id == null
    && saleOrRole.email == null
    && saleOrRole.phone == null;
  return {
    id: saleOrRole.role_id ?? nested?.id ?? (isPlainRole ? saleOrRole.id : null) ?? null,
    name: String(fromRoleFields || (isPlainRole ? saleOrRole.name : "") || "").trim(),
  };
}

/** أدوار الأدمن — وصول كامل + إدارة صلاحيات الجميع (الأدمن فقط) */
export function isAdminRole(role) {
  if (!role) return false;
  const id = String(role.id ?? role.role_id ?? "").trim().toLowerCase();
  const name = normalizeRoleName(role.name ?? role.role_name ?? role.roleLabel ?? "");

  if (id === "admin" || id === "1") return true;
  if (ADMIN_ROLE_NAMES.has(name)) return true;

  return false;
}

/** مدير العملاء */
export function isCustomerManagerRole(role) {
  if (!role) return false;
  if (isCustomerServiceManagerRole(role)) return false;
  const name = normalizeRoleName(role.name ?? role.role_name ?? role.roleLabel ?? "");
  if (CUSTOMER_MANAGER_ROLE_NAMES.has(name)) return true;
  // بعد التطبيع: "مدير العملاء" → قد تتحول ة→ه في كلمات أخرى؛ نطابق بالكلمات المفتاحية
  return name.includes("مدير العملاء") || name.includes("مدير عملاء") || name.includes("customer manager");
}

/** مدير خدمة العملاء */
export function isCustomerServiceManagerRole(role) {
  if (!role) return false;
  const name = normalizeRoleName(role.name ?? role.role_name ?? role.roleLabel ?? "");
  if (CUSTOMER_SERVICE_MANAGER_ROLE_NAMES.has(name)) return true;
  if (name.includes("customer service manager") || name.includes("cs manager")) return true;
  // مدير + خدمة/خدمه + عملاء
  return name.includes("مدير") && name.includes("خدمه") && name.includes("عمل");
}

/** دور «مدير» فقط (مش مدير النظام / مدير العملاء / مدير خدمة العملاء) */
export function isGeneralManagerRole(role) {
  if (!role) return false;
  if (isAdminRole(role) || isCustomerManagerRole(role) || isCustomerServiceManagerRole(role)) {
    return false;
  }
  const name = normalizeRoleName(role.name ?? role.role_name ?? role.roleLabel ?? "");
  if (GENERAL_MANAGER_ROLE_NAMES.has(name)) return true;
  // اسم قصير «مدير» بدون لاحقة
  return name === "مدير";
}

/** لوحة الرحلات: /trips/total و with-driver و without-driver — والسائقين والعملاء */
export function canUseTripOverviewApis(role) {
  return (
    isAdminRole(role)
    || isCustomerManagerRole(role)
    || isCustomerServiceManagerRole(role)
    || isGeneralManagerRole(role)
  );
}

/** دخول من /api/sales/login بدون اختيار أكونت (مثل الأدمن) */
export function shouldLoginWithoutAccountId(role) {
  return isAdminRole(role) || isCustomerServiceManagerRole(role);
}

let currentRoleCache = null;
let currentRoleCacheAt = 0;
const ROLE_CACHE_MS = 60_000;

/** يحل دور المستخدم الحالي من role_id في الجلسة */
export async function resolveCurrentUserRole() {
  const { getCurrentSale } = await import("./authService.js");
  const sale = getCurrentSale();
  const roleId = sale?.role_id ?? null;
  if (roleId == null || roleId === "") return null;

  const now = Date.now();
  if (
    currentRoleCache
    && String(currentRoleCache.id) === String(roleId)
    && now - currentRoleCacheAt < ROLE_CACHE_MS
  ) {
    return currentRoleCache;
  }

  try {
    const roles = await fetchRoles();
    const match = roles.find((r) => String(r.id) === String(roleId));
    currentRoleCache = match ?? {
      id: roleId,
      name: String(
        sale?.role_name
        ?? sale?.role?.role_name
        ?? sale?.role?.name
        ?? (typeof sale?.role === "string" ? sale.role : "")
        ?? "",
      ),
    };
  } catch {
    currentRoleCache = {
      id: roleId,
      name: String(
        sale?.role_name
        ?? sale?.role?.role_name
        ?? sale?.role?.name
        ?? (typeof sale?.role === "string" ? sale.role : "")
        ?? "",
      ),
    };
  }
  currentRoleCacheAt = now;
  return currentRoleCache;
}

/** true لو الدور أدمن أو مدير العملاء أو مدير خدمة العملاء أو مدير → قوائم عامة بدون sale_id */
export async function shouldUseTripOverviewApis() {
  const role = await resolveCurrentUserRole();
  return canUseTripOverviewApis(role);
}

/** نفس شرط الأدمن/مدير العملاء/مدير خدمة العملاء/مدير — للعملاء والسائقين والرحلات */
export async function shouldBypassAccountSaleScope() {
  return shouldUseTripOverviewApis();
}

export function clearCurrentUserRoleCache() {
  currentRoleCache = null;
  currentRoleCacheAt = 0;
}

export function isProtectedRole(role) {
  return isAdminRole(role);
}

export function findAdminRole(roles = []) {
  return roles.find((r) => isAdminRole(r));
}

export async function fetchRoles() {
  const [rolesRes, links] = await Promise.all([
    fetch(`${API_BASE}/roles`, { headers: await authHeaders() }).then(parseResponse),
    fetchRolePermissionLinks().catch(() => []),
  ]);

  const list = Array.isArray(rolesRes?.data) ? rolesRes.data : [];
  const roles = list.map((r) => normalizeRole(r, links));
  return roles.sort((a, b) => Number(a.id) - Number(b.id));
}

/** @deprecated استخدم fetchRoles — لا يوجد realtime من الـ API */
export function subscribeRoles(callback) {
  fetchRoles()
    .then(callback)
    .catch((err) => {
      console.error("[roles] fetch error:", err);
      callback([]);
    });
  return () => {};
}

export async function createRole({ name, description = "" }) {
  const trimmedName = name?.trim();
  if (!trimmedName) throw new Error("اسم الدور مطلوب");

  const res = await trackedFetch(`${API_BASE}/roles`, {
    method: "POST",
    headers: await authHeaders(true),
    body: JSON.stringify({
      role_name: trimmedName,
      description: description?.trim() || "",
    }),
  });

  const data = await parseResponse(res);
  return normalizeRole(data?.data ?? data, []);
}

export async function updateRole(roleId, patch) {
  if (!roleId) throw new Error("معرّف الدور مطلوب");

  const body = {};
  if (patch.name !== undefined) body.role_name = patch.name;
  if (patch.description !== undefined) body.description = patch.description;

  if (Object.keys(body).length) {
    const res = await trackedFetch(`${API_BASE}/roles/${roleId}`, {
      method: "PUT",
      headers: await authHeaders(true),
      body: JSON.stringify(body),
    });
    await parseResponse(res);
  }

  if (patch.permissionIds !== undefined) {
    await syncRolePermissions(roleId, patch.permissionIds);
  }
}

export async function updateRolePermissions(roleId, permissionIds) {
  if (!roleId) throw new Error("معرّف الدور مطلوب");
  if (isProtectedRole({ id: roleId })) return;
  await syncRolePermissions(roleId, Array.isArray(permissionIds) ? permissionIds : []);
}

export async function deleteRole(roleId) {
  if (!roleId) throw new Error("معرّف الدور مطلوب");
  if (isProtectedRole({ id: roleId })) throw new Error("لا يمكن حذف دور مدير النظام");

  const res = await trackedFetch(`${API_BASE}/roles/${roleId}`, {
    method: "DELETE",
    headers: await authHeaders(),
  });
  await parseResponse(res);
}

export function formatRoleDate(value) {
  if (!value) return "—";
  const d = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ar-SA");
}
