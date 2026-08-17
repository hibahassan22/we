import { getCurrentSale, getCurrentAccountId } from "../services/authService.js";
import { normalizeSalesIdForApi } from "../services/driverViolationsService.js";
import {
  fetchSalesList,
  normalizeEmail,
  resolveSalesRecordId,
} from "../services/salesService.js";
import { loadPlatformAccountsWithMembers } from "../services/platformAccountsService.js";

function saleReferenceKeys(sale) {
  if (!sale) return [];
  const keys = new Set();
  for (const v of [
    sale.id,
    sale.uid,
    sale.sales_id,
    sale.user_id,
    sale.firebase_uid,
    sale.email,
  ]) {
    if (v != null && v !== "") keys.add(String(v).trim());
  }
  return [...keys];
}

function memberMatchesRefs(member, refs, salesList) {
  if (!member) return false;
  for (const key of [member.id, member.uid, member.user_id, member.sales_id, member.email]) {
    if (key == null || key === "") continue;
    const s = String(key).trim();
    if (refs.has(s)) return true;
    const pk = resolveSalesRecordId(salesList, s);
    if (pk && refs.has(pk)) return true;
  }
  const email = String(member.email ?? "").trim().toLowerCase();
  if (email && refs.has(email)) return true;
  return false;
}

function groupedAccountApiId(account) {
  if (!account) return null;
  if (account.apiAccountId != null && account.apiAccountId !== "") {
    return String(account.apiAccountId);
  }
  const key = String(account.accountKey ?? "");
  if (key.startsWith("api-")) return key.slice(4);
  return null;
}

/** سجل /api/sales المطابق للمستخدم الحالي */
export function findCurrentSalesRecord(salesList = []) {
  const sale = getCurrentSale();
  if (!sale) return null;
  const list = Array.isArray(salesList) ? salesList : [];
  const idStr = sale.id != null ? String(sale.id) : "";
  const uidStr = sale.uid != null ? String(sale.uid) : "";
  const email = normalizeEmail(sale.email);
  return (
    list.find((s) => {
      const sid = String(s.id ?? "");
      if (idStr && sid === idStr) return true;
      if (uidStr && sid === uidStr) return true;
      if (sale.uid && String(s.uid ?? "") === String(sale.uid)) return true;
      if (email && normalizeEmail(s.email) === email) return true;
      return false;
    }) ?? null
  );
}

/**
 * معرّف الموظف لحقول التتبع (sale_id / sales_id) —
 * لازم يكون id سجل /api/sales (مثل abc4565s) عشان payments/report يملأ employee_name.
 */
export function resolveCurrentSalesIdForApi(salesList = []) {
  const sale = getCurrentSale();
  if (!sale) return "";
  const record = findCurrentSalesRecord(salesList);
  const fromRecord = normalizeSalesIdForApi(
    record?.id ?? record?.uid ?? record?.sales_id ?? record?.user_id,
  );
  if (fromRecord) return fromRecord;
  return normalizeSalesIdForApi(
    sale.id ?? sale.uid ?? sale.sales_id ?? sale.user_id ?? sale.firebase_uid,
  );
}

/** المفتاح الرقمي لسجل المبيعات (assigned_to) */
/** معرّف API لموظف — يفضّل id سجل /api/sales (تتبع employee_name) */
export function resolveSalesUidForApi(salesList = [], reference) {
  const pk = resolveSalesRecordId(salesList, reference);
  if (!pk) return "";
  const list = Array.isArray(salesList) ? salesList : [];
  const record =
    list.find((s) => String(s.id) === pk)
    ?? list.find((s) => {
      const uid = String(s.uid ?? s.user_id ?? s.sales_id ?? "");
      return uid === pk;
    });
  return normalizeSalesIdForApi(
    record?.id ?? record?.uid ?? record?.sales_id ?? record?.user_id ?? pk,
  );
}

export function resolveCurrentSalesPk(salesList = []) {
  const sale = getCurrentSale();
  if (!sale) return "";
  const record = findCurrentSalesRecord(salesList);
  if (record?.id != null && record.id !== "") return String(record.id);
  return (
    resolveSalesRecordId(salesList, sale.id)
    ?? resolveSalesRecordId(salesList, sale.email)
    ?? ""
  );
}

/** account_id من الجلسة — sale أو الأكونت المختار عند الدخول */
export function resolveAccountIdFromSession() {
  return getCurrentAccountId();
}

/** account_id لحساب المنصة الذي ينتمي إليه المستخدم الحالي */
export function resolvePlatformAccountIdForCurrentUser(
  groupedAccounts = [],
  salesList = [],
) {
  const fromSession = resolveAccountIdFromSession();
  if (fromSession) return fromSession;

  const sale = getCurrentSale();
  if (!sale) return null;

  const refs = new Set(saleReferenceKeys(sale));
  const pk = resolveCurrentSalesPk(salesList);
  if (pk) refs.add(pk);

  for (const acc of groupedAccounts) {
    const apiId = groupedAccountApiId(acc);
    if (!apiId) continue;
    const members = acc.members ?? (acc.uid || acc.id ? [acc] : []);
    if (members.some((m) => memberMatchesRefs(m, refs, salesList))) {
      return apiId;
    }
  }
  return null;
}

/**
 * سياق الإسناد: الموظف الحالي + أكونت المنصة.
 * @returns {{ sales_id: string, sales_pk: string, account_id: string|null }}
 */
export function resolveAssignmentActors(salesList = [], groupedAccounts = []) {
  return {
    sales_id: resolveCurrentSalesIdForApi(salesList),
    sales_pk: resolveCurrentSalesPk(salesList),
    account_id: resolvePlatformAccountIdForCurrentUser(groupedAccounts, salesList),
  };
}

let actorCache = null;
let actorCachePromise = null;

/** جلب sales_id + account_id (اختياري) للمستخدم الحالي — مع تخزين مؤقت */
export async function fetchApiActorContext({ refresh = false } = {}) {
  if (!refresh && actorCache) return { ...actorCache };
  if (!refresh && actorCachePromise) return actorCachePromise;

  actorCachePromise = (async () => {
    let salesList = [];
    let grouped = [];
    try {
      salesList = await fetchSalesList();
      grouped = await loadPlatformAccountsWithMembers(salesList);
    } catch {
      /* ignore */
    }
    actorCache = resolveAssignmentActors(salesList, grouped);
    return { ...actorCache };
  })();

  try {
    return await actorCachePromise;
  } finally {
    actorCachePromise = null;
  }
}

export function clearApiActorContextCache() {
  actorCache = null;
  actorCachePromise = null;
}

/** دمج sales_id و account_id (إن وُجد) في جسم JSON */
export function mergeApiActorFields(payload, actor, overrides = {}) {
  const out = { ...(payload ?? {}) };
  const sales_id = overrides.sales_id ?? actor?.sales_id;
  const account_id = overrides.account_id ?? actor?.account_id;
  if (sales_id != null && sales_id !== "") {
    const sid = String(sales_id);
    out.sales_id = sid;
    out.sale_id = sid;
  }
  if (account_id != null && account_id !== "") out.account_id = String(account_id);
  return out;
}

/** إلحاق sales_id و account_id (اختياري) بـ FormData */
export function appendApiActorToFormData(fd, actor, overrides = {}) {
  if (!fd || typeof fd.append !== "function") return;
  const sales_id = overrides.sales_id ?? actor?.sales_id;
  const account_id = overrides.account_id ?? actor?.account_id;
  if (sales_id != null && sales_id !== "") {
    const sid = String(sales_id);
    for (const key of ["sales_id", "sale_id", "employee_id", "performed_by_id"]) {
      fd.append(key, sid);
    }
  }
  if (account_id != null && account_id !== "") {
    fd.append("account_id", String(account_id));
  }
}

export async function withApiActorPayload(payload, overrides = {}) {
  const actor = await fetchApiActorContext();
  return mergeApiActorFields(payload, actor, overrides);
}

export async function withApiActorFormData(fd, overrides = {}) {
  const actor = await fetchApiActorContext({ refresh: true });
  appendApiActorToFormData(fd, actor, overrides);
  applyTrackingActorToFormData(fd, await fetchTrackingActor(overrides));
  return fd;
}

/**
 * sale_id + account_id للتتبع في النشاطات وتقرير الدفعات.
 * @returns {{ sales_id: string, sale_id: string, account_id: string|undefined }}
 */
export async function fetchTrackingActor(overrides = {}) {
  const actor = await fetchApiActorContext({ refresh: true });
  const sales_id = String(
    overrides.sales_id ?? overrides.sale_id ?? actor.sales_id ?? "",
  ).trim();
  let account_id =
    overrides.account_id != null && overrides.account_id !== ""
      ? String(overrides.account_id)
      : actor.account_id != null && actor.account_id !== ""
        ? String(actor.account_id)
        : undefined;
  if (!account_id) {
    const fromSession = getCurrentAccountId();
    if (fromSession) account_id = fromSession;
  }
  return { sales_id, sale_id: sales_id, account_id };
}

export function applyTrackingActorToFormData(fd, tracking) {
  if (!fd || typeof fd.set !== "function" || !tracking) return;
  if (tracking.sales_id) {
    const sid = String(tracking.sales_id);
    for (const key of ["sales_id", "sale_id", "employee_id", "performed_by_id"]) {
      fd.set(key, sid);
    }
  }
  if (tracking.account_id) fd.set("account_id", String(tracking.account_id));
}

export function applyTrackingActorToPayload(payload, tracking) {
  const out = { ...(payload ?? {}) };
  if (!tracking) return out;
  if (tracking.sales_id) {
    out.sales_id = tracking.sales_id;
    out.sale_id = tracking.sale_id;
  }
  if (tracking.account_id) out.account_id = tracking.account_id;
  return out;
}
