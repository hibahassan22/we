import { resolveAllAccountIdsForSale } from "../lib/platformAccountMembership.js";

import {

  assertLocalAccountSessionsAvailable,

  claimLocalAccountSessions,

  LOCAL_ACCOUNT_SESSION_BUSY_MESSAGE,

  releaseLocalAccountSessions,

  validateLocalAccountSessions,

} from "../lib/accountLocalSessionLock.js";



const ADMIN_SESSION_API = "/api/admin/account-session";



export const ACCOUNT_SESSION_ACTIVE_MESSAGE = LOCAL_ACCOUNT_SESSION_BUSY_MESSAGE;



function parseJson(res, text) {

  try {

    return text ? JSON.parse(text) : {};

  } catch {

    return { message: text };

  }

}



function newSessionKey() {

  if (typeof crypto !== "undefined" && crypto.randomUUID) {

    return crypto.randomUUID();

  }

  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

}



export function createAccountSessionMeta() {

  return {

    key: newSessionKey(),

    accountIds: [],

    expiresAt: null,

    localLock: false,

  };

}



async function postAccountSession(path, { token, body }) {

  let res;

  let text = "";

  try {

    res = await fetch(`${ADMIN_SESSION_API}${path}`, {

      method: "POST",

      headers: {

        Accept: "application/json",

        "Content-Type": "application/json",

        ...(token ? { Authorization: `Bearer ${token}` } : {}),

      },

      body: JSON.stringify(body ?? {}),

    });

    text = await res.text();

  } catch {

    return { res: null, data: {}, unavailable: true };

  }

  const data = parseJson(res, text);

  return { res, data, unavailable: false };

}



async function tryServerClaim(sale, token, sessionKey, accountIds) {

  const { res, data, unavailable } = await postAccountSession("/claim", {

    token,

    body: {

      saleId: String(sale.id),

      sessionKey,

      accountIds,

    },

  });



  if (unavailable || !res) {

    return { ok: true, skipped: true };

  }



  if (!res.ok) {

    const msg =

      data?.message

      ?? (data?.code === "ACCOUNT_SESSION_ACTIVE" ? ACCOUNT_SESSION_ACTIVE_MESSAGE : null)

      ?? `فشل تسجيل الدخول (${res.status})`;

    const err = new Error(msg);

    err.code = data?.code ?? "ACCOUNT_SESSION_ERROR";

    err.data = data;

    throw err;

  }



  return {

    ok: true,

    accountIds: data.accountIds?.length ? data.accountIds.map(String) : accountIds,

    expiresAt: data.expiresAt ?? null,

  };

}



export async function claimPlatformAccountSession(sale, token, loginExtras = null) {

  const meta = createAccountSessionMeta();

  const saleId = sale?.id;

  if (!saleId) return meta;



  let accountIds = await resolveAllAccountIdsForSale(sale, token, loginExtras);

  accountIds = accountIds.map((id) => String(id).trim()).filter(Boolean);



  if (!accountIds.length) {

    return meta;

  }



  if (token) {

    const server = await tryServerClaim(sale, token, meta.key, accountIds);

    if (server.accountIds?.length) {

      accountIds = server.accountIds.map(String);

    }

    meta.expiresAt = server.expiresAt ?? null;

  }



  assertLocalAccountSessionsAvailable(accountIds, sale);

  claimLocalAccountSessions(accountIds, sale);



  meta.accountIds = accountIds;

  meta.localLock = true;

  return meta;

}



export async function releasePlatformAccountSession(sessionData) {

  const sale = sessionData?.sale;

  const accountSession = sessionData?.accountSession;

  const accountIds = accountSession?.accountIds ?? [];



  releaseLocalAccountSessions(accountIds, sale);



  if (!accountSession?.key || !accountIds.length) return;

  // جلسات Laravel تُدار عبر /api/account-users/logout — لا تستخدم admin API المحلي
  if (accountSession.backend === "laravel") return;



  try {

    const { res, unavailable } = await postAccountSession("/release", {

      body: {

        sessionKey: accountSession.key,

        accountIds,

      },

    });

    if (!unavailable && res && !res.ok) {

      console.warn("[account-session] release HTTP", res.status);

    }

  } catch (err) {

    console.warn("[account-session] release failed:", err);

  }

}



export async function verifyPlatformAccountSession(sessionData) {

  const sale = sessionData?.sale;

  const token = sessionData?.token ?? sale?.token ?? null;

  const accountSession = sessionData?.accountSession;

  const accountIds = accountSession?.accountIds ?? [];



  if (accountIds.length) {

    validateLocalAccountSessions(accountIds, sale);

  }



  if (!accountSession?.key || !accountIds.length || !token) {

    return true;

  }

  if (accountSession.backend === "laravel") {

    return true;

  }



  const { res, data, unavailable } = await postAccountSession("/verify", {

    token,

    body: {

      saleId: String(sale?.id ?? ""),

      sessionKey: accountSession.key,

      accountIds: accountSession.accountIds,

    },

  });



  if (unavailable || !res) return true;



  if (!res.ok) {

    const err = new Error(data?.message || "انتهت جلسة الأكونت");

    err.code = data?.code ?? "ACCOUNT_SESSION_INVALID";

    throw err;

  }



  if (data.expiresAt) {

    accountSession.expiresAt = data.expiresAt;

  }

  return true;

}


