const PREFIX = "active_account_";
const BC_NAME = "drivo_active_account_session";

export const LOCAL_ACCOUNT_SESSION_TTL_MS = null;

export const LOCAL_ACCOUNT_SESSION_BUSY_MESSAGE =
  "يوجد مستخدم آخر من هذا الأكونت مسجّل دخوله حالياً. يجب أن يسجّل خروجه أولاً.";

function storageKey(accountId) {
  return `${PREFIX}${String(accountId)}`;
}

function sessionExpired(data) {
  if (!data) return true;
  if (data.expiresAt == null || data.expiresAt === "") return false;
  const exp = Number(data.expiresAt);
  return !Number.isFinite(exp) || exp <= Date.now();
}

function broadcastSessionChange(accountId) {
  try {
    const bc = new BroadcastChannel(BC_NAME);
    bc.postMessage({ type: "change", accountId: String(accountId) });
    bc.close();
  } catch {
    /* ignore */
  }
}

export function readLocalAccountSession(accountId) {
  try {
    const raw = localStorage.getItem(storageKey(accountId));
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") {
      localStorage.removeItem(storageKey(accountId));
      return null;
    }
    if (sessionExpired(data)) {
      localStorage.removeItem(storageKey(accountId));
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function isSameSaleUser(active, sale) {
  if (!active || !sale) return false;

  const saleKeys = new Set();
  for (const v of [
    sale.id,
    sale.uid,
    sale.user_id,
    sale.sales_id,
    sale.sale_id,
  ]) {
    if (v != null && v !== "") saleKeys.add(String(v).trim());
  }

  const activeKeys = [
    active.userId,
    active.userUid,
  ]
    .filter((v) => v != null && v !== "")
    .map((v) => String(v).trim());

  return activeKeys.some((k) => saleKeys.has(k));
}

export function assertLocalAccountSessionsAvailable(accountIds, sale) {
  const uid = String(sale?.id ?? "").trim();
  if (!uid) return;

  for (const accountId of accountIds ?? []) {
    const active = readLocalAccountSession(accountId);
    if (!active) continue;
    if (isSameSaleUser(active, sale)) continue;

    const who = active.userName || active.email || "مستخدم آخر";
    const err = new Error(`${LOCAL_ACCOUNT_SESSION_BUSY_MESSAGE} (${who})`);
    err.code = "ACCOUNT_SESSION_ACTIVE";
    throw err;
  }
}

export function claimLocalAccountSessions(accountIds, sale) {
  const uid = String(sale?.id ?? "").trim();
  if (!uid || !accountIds?.length) return;

  const payload = {
    userId: uid,
    userUid: String(sale?.uid ?? sale?.user_id ?? sale?.sales_id ?? "").trim(),
    userName: String(sale?.name ?? sale?.full_name ?? "").trim(),
    email: String(sale?.email ?? "").trim(),
    expiresAt:
      LOCAL_ACCOUNT_SESSION_TTL_MS != null
        ? Date.now() + LOCAL_ACCOUNT_SESSION_TTL_MS
        : null,
  };

  for (const accountId of accountIds) {
    const key = storageKey(accountId);
    const active = readLocalAccountSession(accountId);
    if (active && !isSameSaleUser(active, sale)) {
      const who = active.userName || active.email || "مستخدم آخر";
      const err = new Error(`${LOCAL_ACCOUNT_SESSION_BUSY_MESSAGE} (${who})`);
      err.code = "ACCOUNT_SESSION_ACTIVE";
      throw err;
    }
    localStorage.setItem(key, JSON.stringify(payload));
    broadcastSessionChange(accountId);
  }
}

export function touchLocalAccountSessions(accountIds, sale) {
  const uid = String(sale?.id ?? "").trim();
  if (!uid || !accountIds?.length) return;

  for (const accountId of accountIds) {
    const key = storageKey(accountId);
    const active = readLocalAccountSession(accountId);
    if (!active || !isSameSaleUser(active, sale)) continue;
    const next = {
      ...active,
      expiresAt:
        LOCAL_ACCOUNT_SESSION_TTL_MS != null
          ? Date.now() + LOCAL_ACCOUNT_SESSION_TTL_MS
          : null,
    };
    localStorage.setItem(key, JSON.stringify(next));
  }
}

export function releaseLocalAccountSessions(accountIds, saleOrUserId) {
  const sale =
    saleOrUserId && typeof saleOrUserId === "object"
      ? saleOrUserId
      : { id: saleOrUserId };
  const uid = sale?.id != null ? String(sale.id) : null;

  for (const accountId of accountIds ?? []) {
    const key = storageKey(accountId);
    if (!uid) {
      localStorage.removeItem(key);
      broadcastSessionChange(accountId);
      continue;
    }
    const active = readLocalAccountSession(accountId);
    if (!active || isSameSaleUser(active, sale)) {
      localStorage.removeItem(key);
      broadcastSessionChange(accountId);
    }
  }
}

export function validateLocalAccountSessions(accountIds, sale) {
  const uid = String(sale?.id ?? "").trim();
  if (!accountIds?.length) return true;

  for (const accountId of accountIds) {
    const active = readLocalAccountSession(accountId);
    if (!active) {
      const err = new Error("انتهت جلسة الأكونت — سجّل الدخول مجدداً");
      err.code = "ACCOUNT_SESSION_EXPIRED";
      throw err;
    }
    if (!isSameSaleUser(active, sale)) {
      const err = new Error(LOCAL_ACCOUNT_SESSION_BUSY_MESSAGE);
      err.code = "ACCOUNT_SESSION_SUPERSEDED";
      throw err;
    }
  }
  touchLocalAccountSessions(accountIds, sale);
  return true;
}

export function subscribeLocalAccountSessionChanges(accountIds, sale, onConflict) {
  const uid = String(sale?.id ?? "").trim();
  if (!uid || !accountIds?.length) return () => {};

  const check = () => {
    try {
      validateLocalAccountSessions(accountIds, sale);
    } catch (err) {
      // مستخدم تاني أخذ الجلسة → اخرج
      if (err?.code === "ACCOUNT_SESSION_SUPERSEDED" || err?.code === "ACCOUNT_SESSION_ACTIVE") {
        onConflict?.();
        return;
      }
      // القفل اختفى (مثلاً بعد مسح storage) → أعد المطالبة بدل الطرد
      if (err?.code === "ACCOUNT_SESSION_EXPIRED") {
        try {
          claimLocalAccountSessions(accountIds, sale);
        } catch (claimErr) {
          if (claimErr?.code === "ACCOUNT_SESSION_ACTIVE") onConflict?.();
        }
      }
    }
  };

  const onStorage = (ev) => {
    if (!ev.key || !ev.key.startsWith(PREFIX)) return;
    const accountId = ev.key.slice(PREFIX.length);
    if (!accountIds.map(String).includes(String(accountId))) return;
    check();
  };

  let bc;
  try {
    bc = new BroadcastChannel(BC_NAME);
    bc.onmessage = (ev) => {
      const id = ev?.data?.accountId;
      if (id && accountIds.map(String).includes(String(id))) check();
    };
  } catch {
    bc = null;
  }

  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("storage", onStorage);
    bc?.close();
  };
}
