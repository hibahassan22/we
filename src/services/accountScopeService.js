import { getIdToken, getSession, getCurrentSale } from "./authService.js";
import { fetchApiActorContext } from "../lib/assignmentContext.js";
import { fetchPlatformAccounts } from "./platformAccountsService.js";
import { resolveAllAccountIdsForSale } from "../lib/platformAccountMembership.js";

const API_BASE = "/api";

async function scopeHeaders() {
  const token = await getIdToken();
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function extractList(json) {
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.data)) return json.data;
  if (Array.isArray(json?.customers)) return json.customers;
  if (Array.isArray(json?.trips)) return json.trips;
  if (Array.isArray(json?.drivers)) return json.drivers;
  if (json?.data?.data && Array.isArray(json.data.data)) return json.data.data;
  return [];
}

/** sale_id للموظف الحالي — id سجل /api/sales */
export async function resolveCurrentSaleIdForScope() {
  try {
    const actor = await fetchApiActorContext();
    if (actor?.sales_id) return String(actor.sales_id).trim();
  } catch {
    /* ignore */
  }
  const sale = getCurrentSale();
  return String(sale?.id ?? "").trim();
}

/** POST /api/account/customers — عملاء الأكونت المشتركين */
export async function fetchAccountScopedCustomers(saleId) {
  const sid = String(saleId ?? "").trim();
  if (!sid) return null;

  const res = await fetch(`${API_BASE}/account/customers`, {
    method: "POST",
    headers: await scopeHeaders(),
    body: JSON.stringify({ sale_id: sid }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error || `فشل جلب عملاء الأكونت (${res.status})`);
  }
  return extractList(json);
}

/** POST /api/account/trips — رحلات الأكونت المشتركة */
export async function fetchAccountScopedTrips(saleId) {
  const sid = String(saleId ?? "").trim();
  if (!sid) return null;

  const res = await fetch(`${API_BASE}/account/trips`, {
    method: "POST",
    headers: await scopeHeaders(),
    body: JSON.stringify({ sale_id: sid }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error || `فشل جلب رحلات الأكونت (${res.status})`);
  }
  return extractList(json);
}

/** POST /api/account/drivers — سائقون الأكونت المشتركون */
export async function fetchAccountScopedDrivers(saleId) {
  const sid = String(saleId ?? "").trim();
  if (!sid) return null;

  const res = await fetch(`${API_BASE}/account/drivers`, {
    method: "POST",
    headers: await scopeHeaders(),
    body: JSON.stringify({ sale_id: sid }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error || `فشل جلب سائقي الأكونت (${res.status})`);
  }
  return extractList(json);
}

/** اسم الأكونت + account_id للمستخدم الحالي */
export async function resolveCurrentAccountDisplay() {
  const session = getSession();
  const sale = session?.sale ?? getCurrentSale();
  if (!sale) return { accountId: "", accountName: "" };

  const token = session?.token ?? sale?.token ?? null;
  const fromSession = session?.accountSession?.accountIds?.[0]
    ?? sale?.account_id
    ?? null;

  let accountId = fromSession != null && fromSession !== "" ? String(fromSession) : "";

  if (!accountId) {
    const ids = await resolveAllAccountIdsForSale(sale, token).catch(() => []);
    accountId = ids[0] ?? "";
  }

  if (!accountId) return { accountId: "", accountName: "" };

  const sessionName = String(session?.accountSession?.accountName ?? "").trim();
  if (sessionName) {
    return { accountId: String(accountId), accountName: sessionName };
  }

  const fromSale = String(
    sale?.account_name
    ?? sale?.account?.name
    ?? sale?.platform_account?.name
    ?? "",
  ).trim();
  if (fromSale) {
    return { accountId: String(accountId), accountName: fromSale };
  }

  try {
    const accounts = await fetchPlatformAccounts();
    const match = (Array.isArray(accounts) ? accounts : []).find(
      (a) => String(a.id) === String(accountId),
    );
    const name = String(match?.name ?? match?.account_name ?? "").trim();
    if (name) {
      return { accountId: String(accountId), accountName: name };
    }
  } catch {
    /* ignore */
  }

  try {
    const res = await fetch(`${API_BASE}/accounts`, { headers: { Accept: "application/json" } });
    const json = await res.json().catch(() => ({}));
    const pageData = json?.data;
    const list = Array.isArray(pageData?.data)
      ? [...pageData.data]
      : Array.isArray(json?.data)
        ? [...json.data]
        : [];
    const lastPage = Number(pageData?.last_page ?? 1);
    if (lastPage > 1) {
      for (let p = 2; p <= lastPage; p += 1) {
        const pageRes = await fetch(`${API_BASE}/accounts?page=${p}`, {
          headers: { Accept: "application/json" },
        });
        const pageJson = await pageRes.json().catch(() => ({}));
        const rows = pageJson?.data?.data;
        if (Array.isArray(rows)) list.push(...rows);
      }
    }
    const match = list.find((a) => String(a.id) === String(accountId));
    const name = String(match?.name ?? match?.account_name ?? "").trim();
    if (name) {
      return { accountId: String(accountId), accountName: name };
    }
  } catch {
    /* ignore */
  }

  return { accountId: String(accountId), accountName: "" };
}
