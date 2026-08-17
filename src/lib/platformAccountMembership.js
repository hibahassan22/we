const API_BASE = "/api";

/** account_id لأكونت المنصة من سجل الموظف أو رد تسجيل الدخول */
export function accountIdsFromSaleRecord(sale, loginExtras = null) {
  const ids = new Set();
  const push = (v) => {
    if (v != null && v !== "") ids.add(String(v).trim());
  };

  for (const src of [sale, loginExtras]) {
    if (!src || typeof src !== "object") continue;
    push(src.account_id);
    push(src.platform_account_id);
    push(src.accountId);
    const acc = src.account ?? src.platform_account;
    if (acc && typeof acc === "object") push(acc.id ?? acc.account_id);
  }

  return [...ids];
}

export function saleReferenceKeys(sale) {
  const keys = new Set();
  if (!sale) return keys;
  for (const v of [
    sale.id,
    sale.uid,
    sale.user_id,
    sale.sales_id,
    sale.sale_id,
    sale.firebase_uid,
  ]) {
    if (v != null && v !== "") keys.add(String(v).trim());
  }
  const email = String(sale.email ?? "").trim().toLowerCase();
  if (email) keys.add(email);
  return keys;
}

export function memberRowMatchesSale(member, sale) {
  if (!member || !sale) return false;
  const refs = saleReferenceKeys(sale);
  const nested = member.sale ?? member.sales ?? member.sale_record;
  if (nested && typeof nested === "object") {
    for (const v of [nested.id, nested.uid, nested.user_id, nested.sales_id]) {
      if (v != null && refs.has(String(v).trim())) return true;
    }
    const em = String(nested.email ?? "").trim().toLowerCase();
    if (em && refs.has(em)) return true;
  }
  for (const key of [
    member.sale_id,
    member.sales_id,
    member.uid,
    member.user_id,
    member.saleId,
  ]) {
    if (key == null || key === "") continue;
    if (refs.has(String(key).trim())) return true;
  }
  const email = String(member.email ?? "").trim().toLowerCase();
  if (email && refs.has(email)) return true;
  return false;
}

function extractList(data) {
  const page = data?.data;
  if (page?.data && Array.isArray(page.data)) return page.data;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data)) return data;
  return [];
}

/** GET /api/account-sales — أعضاء الأكونت (أو كل الربطات بدون account_id) */
export async function fetchAccountSales(token, accountId = null) {
  const qs =
    accountId != null && accountId !== ""
      ? `?account_id=${encodeURIComponent(accountId)}`
      : "";
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetch(`${API_BASE}/account-sales${qs}`, { headers });
    const text = await res.text();
    const json = text ? JSON.parse(text) : {};
    if (!res.ok) return [];
    return extractList(json);
  } catch {
    return [];
  }
}

/** كل account_id للموظف — المصدر الأساسي: GET /account-sales */
export async function resolveAllAccountIdsForSale(sale, token, loginExtras = null) {
  const ids = new Set(accountIdsFromSaleRecord(sale, loginExtras));

  const rows = await fetchAccountSales(token);
  for (const row of rows) {
    if (!memberRowMatchesSale(row, sale)) continue;
    const aid = row?.account_id;
    if (aid != null && aid !== "") ids.add(String(aid));
  }

  if (!ids.size && sale?.id) {
    const sid = String(sale.id).trim();
    for (const row of rows) {
      if (String(row?.sale_id ?? "").trim() === sid && row?.account_id != null) {
        ids.add(String(row.account_id));
      }
    }
  }

  if (!ids.size && token && sale?.id) {
    try {
      const res = await fetch(`${API_BASE}/sales/${encodeURIComponent(sale.id)}`, {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
      const text = await res.text();
      const json = text ? JSON.parse(text) : {};
      if (res.ok) {
        const full = json?.sale ?? json?.data ?? json;
        accountIdsFromSaleRecord(full).forEach((id) => ids.add(id));
        for (const row of rows) {
          if (memberRowMatchesSale(row, full)) {
            const aid = row?.account_id;
            if (aid != null && aid !== "") ids.add(String(aid));
          }
        }
      }
    } catch {
      /* ignore */
    }
  }

  return [...ids]
    .map((id) => String(id).trim())
    .filter((id) => id && !id.startsWith("reg:"));
}

/**
 * أكونتات المنصة للموظف عبر GET /account-sales
 * (مع ?account_id= عند توفره من تسجيل الدخول أو سجل الـ sale)
 */
export async function resolvePlatformAccountIdsForSale(
  sale,
  token,
  loginExtras = null,
) {
  if (!sale) return [];

  const hinted = accountIdsFromSaleRecord(sale, loginExtras);
  const ids = new Set();

  if (hinted.length) {
    await Promise.all(
      hinted.map(async (accountId) => {
        const rows = await fetchAccountSales(token, accountId);
        if (rows.some((row) => memberRowMatchesSale(row, sale))) {
          ids.add(String(accountId));
        }
      }),
    );
    if (ids.size) return [...ids];
  }

  const allRows = await fetchAccountSales(token);
  for (const row of allRows) {
    if (!memberRowMatchesSale(row, sale)) continue;
    const aid = row?.account_id;
    if (aid != null && aid !== "") ids.add(String(aid));
  }

  return [...ids];
}
