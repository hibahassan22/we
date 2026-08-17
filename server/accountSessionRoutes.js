import {
  AccountSessionConflict,
  createAccountSessionStore,
  sessionExpired,
} from "./accountSessionStore.js";

const LARAVEL_API_BASE =
  process.env.LARAVEL_API_BASE ?? "https://drivo1.elmoroj.com/api";

const SESSION_TTL_MS =
  (Number(process.env.ACCOUNT_SESSION_TTL_HOURS) || 12) * 60 * 60 * 1000;

function saleReferenceKeys(sale) {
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

function memberRowMatchesSale(member, sale) {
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
    member.id,
  ]) {
    if (key == null || key === "") continue;
    if (refs.has(String(key).trim())) return true;
  }
  const email = String(member.email ?? "").trim().toLowerCase();
  if (email && refs.has(email)) return true;
  return false;
}

async function parseLaravelJson(res) {
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }
  return { ok: res.ok, status: res.status, data };
}

async function laravelFetch(path, token) {
  const url = `${LARAVEL_API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { headers });
  return parseLaravelJson(res);
}

function extractAccountList(data) {
  const page = data?.data;
  if (page?.data && Array.isArray(page.data)) return page.data;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data)) return data;
  return [];
}

function accountIdsFromSaleRecord(sale) {
  const ids = new Set();
  const push = (v) => {
    if (v != null && v !== "") ids.add(String(v).trim());
  };
  if (!sale || typeof sale !== "object") return [];
  push(sale.account_id);
  push(sale.platform_account_id);
  push(sale.accountId);
  const acc = sale.account ?? sale.platform_account;
  if (acc && typeof acc === "object") push(acc.id ?? acc.account_id);
  return [...ids];
}

function extractAccountSalesList(data) {
  if (Array.isArray(data?.data)) return data.data;
  return extractAccountList(data);
}

async function fetchAccountSales(token, accountId = null) {
  const qs =
    accountId != null && accountId !== ""
      ? `?account_id=${encodeURIComponent(accountId)}`
      : "";
  const { ok, data } = await laravelFetch(`/account-sales${qs}`, token || null);
  if (!ok) return [];
  return extractAccountSalesList(data);
}

export async function resolvePlatformAccountIdsForSale(sale, token) {
  if (!sale) return [];

  const ids = new Set(accountIdsFromSaleRecord(sale));
  const rows = await fetchAccountSales(token || null);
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
  return [...ids];
}

async function verifySaleToken(saleId, token) {
  const id = String(saleId ?? "").trim();
  if (!id || !token) return null;
  const { ok, data } = await laravelFetch(`/sales/${encodeURIComponent(id)}`, token);
  if (!ok) return null;
  return data?.sale ?? data?.data ?? data;
}

async function filterValidAccountIds(sale, token, requestedIds) {
  const fromSale = new Set();
  for (const v of [
    sale?.account_id,
    sale?.platform_account_id,
    sale?.accountId,
  ]) {
    if (v != null && v !== "") fromSale.add(String(v));
  }

  const resolved = new Set(await resolvePlatformAccountIdsForSale(sale, token));
  fromSale.forEach((id) => resolved.add(id));

  if (!resolved.size) {
    return (requestedIds ?? []).map(String).filter(Boolean);
  }
  return (requestedIds ?? [])
    .map(String)
    .filter((id) => id && resolved.has(id));
}

function conflictResponse(res, active, accountId) {
  const name = active?.saleName || active?.email || "مستخدم آخر";
  return res.status(409).json({
    code: "ACCOUNT_SESSION_ACTIVE",
    message:
      `يوجد مستخدم مسجّل دخوله حالياً على هذا الأكونت (${name}). `
      + "يجب أن يسجّل خروجه أولاً أو انتظار انتهاء جلسته.",
    account_id: accountId,
    active_sale_id: active?.saleId ?? null,
    active_sale_name: active?.saleName ?? null,
  });
}

export function registerAccountSessionRoutes(app, { db, adminSdkReady }) {
  const store = createAccountSessionStore({
    db,
    useFirestore: Boolean(adminSdkReady && db),
  });

  if (!adminSdkReady) {
    console.warn(
      "[account-session] Firestore غير مهيأ — استخدام قفل جلسات في الذاكرة (للتطوير فقط)",
    );
  }

  app.post("/api/admin/account-session/claim", async (req, res) => {
    try {
      const header = req.headers.authorization ?? "";
      const token = header.startsWith("Bearer ") ? header.slice(7) : null;
      const { saleId, sessionKey, accountIds: bodyAccountIds } = req.body ?? {};
      if (!token || !saleId || !sessionKey) {
        return res.status(400).json({ message: "بيانات الجلسة غير مكتملة" });
      }

      const sale = await verifySaleToken(saleId, token);
      if (!sale?.id) {
        return res.status(401).json({ code: "UNAUTHORIZED", message: "جلسة غير صالحة" });
      }

      let accountIds = Array.isArray(bodyAccountIds) && bodyAccountIds.length
        ? await filterValidAccountIds(sale, token, bodyAccountIds)
        : await resolvePlatformAccountIdsForSale(sale, token);

      accountIds = [...new Set(accountIds.map(String).filter(Boolean))];

      if (!accountIds.length) {
        return res.json({
          ok: true,
          accountIds: [],
          skipped: true,
        });
      }

      const expiresAt = Date.now() + SESSION_TTL_MS;
      const payload = {
        saleId: String(sale.id),
        saleName: sale.name ?? sale.full_name ?? "",
        email: sale.email ?? "",
        sessionKey: String(sessionKey),
        expiresAt,
      };

      for (const accountId of accountIds) {
        try {
          await store.claim(accountId, payload);
        } catch (err) {
          if (err instanceof AccountSessionConflict) {
            return conflictResponse(res, err.active, accountId);
          }
          throw err;
        }
      }

      return res.json({
        ok: true,
        accountIds,
        expiresAt,
      });
    } catch (err) {
      console.error("[account-session/claim]", err);
      return res.status(500).json({ message: err.message || "خطأ في الخادم" });
    }
  });

  app.post("/api/admin/account-session/release", async (req, res) => {
    try {
      const { sessionKey, accountIds = [] } = req.body ?? {};
      if (!sessionKey || !Array.isArray(accountIds) || accountIds.length === 0) {
        return res.json({ ok: true });
      }

      await Promise.all(
        accountIds.map((id) => store.release(id, sessionKey)),
      );
      return res.json({ ok: true });
    } catch (err) {
      console.error("[account-session/release]", err);
      return res.status(500).json({ message: err.message || "خطأ في الخادم" });
    }
  });

  app.post("/api/admin/account-session/verify", async (req, res) => {
    try {
      const header = req.headers.authorization ?? "";
      const token = header.startsWith("Bearer ") ? header.slice(7) : null;
      const { saleId, sessionKey, accountIds = [] } = req.body ?? {};
      if (!token || !saleId || !sessionKey) {
        return res.status(401).json({ code: "UNAUTHORIZED", message: "جلسة غير صالحة" });
      }

      const sale = await verifySaleToken(saleId, token);
      if (!sale?.id) {
        return res.status(401).json({ code: "UNAUTHORIZED", message: "جلسة غير صالحة" });
      }

      if (!Array.isArray(accountIds) || accountIds.length === 0) {
        return res.json({ ok: true, valid: true });
      }

      for (const accountId of accountIds) {
        const data = await store.get(accountId);
        if (!data) {
          return res.status(401).json({
            code: "ACCOUNT_SESSION_EXPIRED",
            message: "انتهت جلسة الأكونت — سجّل الدخول مجدداً",
          });
        }
        if (sessionExpired(data)) {
          await store.delete(accountId);
          return res.status(401).json({
            code: "ACCOUNT_SESSION_EXPIRED",
            message: "انتهت جلسة الأكونت — سجّل الدخول مجدداً",
          });
        }
        if (
          String(data.sessionKey) !== String(sessionKey)
          || String(data.saleId) !== String(saleId)
        ) {
          return res.status(409).json({
            code: "ACCOUNT_SESSION_SUPERSEDED",
            message: "تم تسجيل دخول مستخدم آخر على هذا الأكونت",
          });
        }
      }

      const expiresAt = Date.now() + SESSION_TTL_MS;
      await Promise.all(
        accountIds.map((accountId) => store.touch(accountId, expiresAt)),
      );

      return res.json({ ok: true, valid: true, expiresAt });
    } catch (err) {
      console.error("[account-session/verify]", err);
      return res.status(500).json({ message: err.message || "خطأ في الخادم" });
    }
  });
}
