import { STATUS_MESSAGES } from "../lib/authErrors.js";
import { normalizePhoneForOtp } from "../lib/phoneValidation.js";
import {
  releasePlatformAccountSession,
} from "./accountSessionService.js";
import {
  claimLocalAccountSessions,
  validateLocalAccountSessions,
} from "../lib/accountLocalSessionLock.js";
import { resolveAllAccountIdsForSale, memberRowMatchesSale } from "../lib/platformAccountMembership.js";
import { decideAccountLoginMode } from "../lib/accountLoginDecision.js";

const SESSION_KEY = "drivo_session";
const API_BASE = "/api";
const ACTIVE_STATUSES = new Set(["active"]);

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setSession(sale, accountSession = null) {
  const { password: _pw, ...safe } = sale ?? {};
  const token = safe.token ?? safe.api_token ?? safe.access_token ?? null;
  const prev = getSession();
  const data = {
    sale: safe,
    token,
    loggedInAt: new Date().toISOString(),
    accountSession: accountSession ?? prev?.accountSession ?? undefined,
  };
  if (!data.accountSession) delete data.accountSession;
  localStorage.setItem(SESSION_KEY, JSON.stringify(data));
  return data;
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  import("../lib/assignmentContext.js")
    .then((m) => m.clearApiActorContextCache?.())
    .catch(() => {});
  import("./roleService.js")
    .then((m) => m.clearCurrentUserRoleCache?.())
    .catch(() => {});
}

export function getCurrentSale() {
  return getSession()?.sale ?? null;
}

/** account_id للأكونت المختار عند تسجيل الدخول */
export function getCurrentAccountId() {
  const sale = getCurrentSale();
  const fromSale = sale?.account_id ?? sale?.platform_account_id;
  if (fromSale != null && fromSale !== "") return String(fromSale);
  const session = getSession();
  const fromMeta = session?.accountSession?.accountIds?.[0];
  if (fromMeta != null && fromMeta !== "") return String(fromMeta);
  return null;
}

export function saleToProfile(sale) {
  if (!sale) return null;
  return {
    uid: sale.id,
    id: sale.id,
    fullName: sale.name ?? "",
    name: sale.name ?? "",
    email: sale.email ?? "",
    phone: sale.phone ?? "",
    role_id: sale.role_id ?? null,
    role: sale.role_id != null ? String(sale.role_id) : "",
    role_name:
      sale.role_name
      ?? sale.role?.role_name
      ?? sale.role?.name
      ?? (typeof sale.role === "string" ? sale.role : "")
      ?? "",
    status: sale.status ?? "active",
    permissions: [],
    target: sale.target,
    main_target: sale.main_target,
  };
}

function parseJsonResponse(res, text) {
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }
  return data;
}

function membershipBadge(isReplacement) {
  return isReplacement ? "عضو مؤقت" : "عضو أساسي";
}

function extractLoginAccountChoices(data) {
  const candidates = [
    data?.accounts,
    data?.data?.accounts,
    data?.available_accounts,
    data?.data?.available_accounts,
    data?.account_options,
    data?.data?.account_options,
    Array.isArray(data?.data) ? data.data : null,
    Array.isArray(data?.memberships) ? data.memberships : null,
    Array.isArray(data?.data?.memberships) ? data.data.memberships : null,
  ];
  for (const raw of candidates) {
    if (!Array.isArray(raw) || !raw.length) continue;
    const mapped = raw
      .map((row) => {
        const id = row?.account_id ?? row?.id ?? row?.account?.id;
        if (id == null || id === "") return null;
        const typeRaw = String(
          row?.type
          ?? row?.role
          ?? row?.membership
          ?? row?.access_type
          ?? row?.member_type
          ?? row?.membership_type
          ?? "",
        ).toLowerCase();
        const isReplacement = Boolean(
          row?.is_replacement
          || row?.replacement
          || row?.is_substitute
          || row?.is_temporary
          || row?.temporary
          || /replacement|substitute|backup|temporary|temp|بديل|مؤقت|احتياط/i.test(typeRaw),
        );
        const name = String(
          row?.name ?? row?.account_name ?? row?.account?.name ?? "",
        ).trim();
        return {
          id,
          name: name || `أكونت #${id}`,
          isReplacement,
          badge: membershipBadge(isReplacement),
        };
      })
      .filter(Boolean);
    if (mapped.length) return mapped;
  }
  return [];
}

function needsAccountSelection(data, accounts = []) {
  if (accounts.length > 1) return true;
  const code = String(data?.code ?? data?.error_code ?? "");
  if (/ACCOUNT_SELECTION|SELECT_ACCOUNT|CHOOSE_ACCOUNT/i.test(code)) return true;
  const msg = String(data?.message ?? data?.error ?? "").toLowerCase();
  return /select.*account|choose.*account|account_id|pick.*account|اختر.*أكونت|حدد.*أكونت/i.test(msg);
}

function parsePublicApiList(json) {
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.data?.data)) return json.data.data;
  if (Array.isArray(json?.data)) return json.data;
  return [];
}

function getPublicApiPagination(json) {
  const page = json?.data;
  if (!page || typeof page !== "object" || Array.isArray(page)) {
    return { currentPage: 1, lastPage: 1 };
  }
  return {
    currentPage: Number(page.current_page ?? 1),
    lastPage: Number(page.last_page ?? 1),
  };
}

async function fetchApiList(path, token = null, { allPages = false } = {}) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const merged = [];
  let page = 1;
  let lastPage = 1;

  try {
    do {
      const qs = page > 1 ? `?page=${page}` : "";
      const res = await fetch(`${API_BASE}${path}${qs}`, { headers });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) break;
      merged.push(...parsePublicApiList(json));
      const meta = getPublicApiPagination(json);
      lastPage = meta.lastPage;
      page += 1;
      if (!allPages) break;
    } while (page <= lastPage);
  } catch {
    /* ignore */
  }

  return merged;
}

function buildAccountsNameMap(accounts) {
  const nameById = new Map();
  for (const acc of accounts) {
    if (acc?.id == null) continue;
    const key = String(acc.id);
    const name = String(acc.name ?? acc.account_name ?? "").trim();
    if (name) nameById.set(key, name);
  }
  return nameById;
}

function mergeLoginAccountChoices(...lists) {
  const byId = new Map();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const acc of list) {
      if (acc?.id == null || acc?.id === "") continue;
      const key = String(acc.id);
      const prev = byId.get(key);
      // أي مصدر يقول مؤقت يفوز — عشان apiChoices بدون type ما يمسحيش البديل
      const isReplacement = Boolean(acc.isReplacement) || Boolean(prev?.isReplacement);
      const name = String(acc.name ?? prev?.name ?? "").trim() || prev?.name || "";
      const badge = isReplacement
        ? (
          (acc.isReplacement && acc.badge)
          || (prev?.isReplacement && prev?.badge)
          || membershipBadge(true)
        )
        : membershipBadge(false);
      byId.set(key, {
        id: acc.id ?? prev?.id,
        name,
        isReplacement,
        badge,
      });
    }
  }
  return [...byId.values()]
    .map((acc) => ({
      ...acc,
      name: acc.name || `أكونت #${acc.id}`,
      badge: acc.badge || membershipBadge(Boolean(acc.isReplacement)),
    }))
    .sort((a, b) => Number(a.id) - Number(b.id));
}

async function resolveAccountNameById(accountId, token = null) {
  if (accountId == null || accountId === "") return "";
  const key = String(accountId);
  const accounts = await fetchApiList("/accounts", token, { allPages: true });
  const match = accounts.find((a) => String(a.id) === key);
  return String(match?.name ?? match?.account_name ?? "").trim();
}

function accountNameFromLoginPayload(payload, sale) {
  const accountObj = payload?.account ?? payload?.platform_account ?? sale?.account ?? sale?.platform_account;
  if (accountObj && typeof accountObj === "object") {
    const name = String(accountObj.name ?? accountObj.account_name ?? "").trim();
    if (name) return name;
  }
  return String(
    payload?.account_name
    ?? sale?.account_name
    ?? "",
  ).trim();
}

/** أكونتات الموظف (أساسي + مؤقت/assign to) من account-sales و account-replacements */
async function discoverLoginAccountsForSale(sale, token = null) {
  const saleId = String(sale?.id ?? "").trim();
  const email = String(sale?.email ?? "").trim().toLowerCase();
  if (!saleId && !email) return [];

  const [salesRows, replacements, accounts, extraIds] = await Promise.all([
    fetchApiList("/account-sales", token, { allPages: true }),
    fetchApiList("/account-replacements", token, { allPages: true }),
    fetchApiList("/accounts", token, { allPages: true }),
    resolveAllAccountIdsForSale(sale, token).catch(() => []),
  ]);

  const nameById = buildAccountsNameMap(accounts);

  // أسماء ناقصة (الأكونتات القديمة مش دايماً في /accounts paginated)
  const missingNameIds = new Set();
  const noteId = (id) => {
    if (id == null || id === "") return;
    const key = String(id);
    if (!nameById.has(key)) missingNameIds.add(key);
  };

  for (const row of salesRows) {
    if (!memberRowMatchesSale(row, sale) && String(row?.sale_id ?? "").trim() !== saleId) continue;
    noteId(row?.account_id);
  }
  for (const id of extraIds) noteId(id);
  for (const rep of replacements) {
    const status = String(rep?.status ?? "").trim();
    if (/expired|منته/i.test(status)) continue;
    const repUser = rep?.replacement_user ?? rep?.replacement_sale ?? rep?.replacement ?? null;
    const repSaleId = String(
      rep?.replacement_sale_id
      ?? rep?.replacementSaleId
      ?? (repUser && typeof repUser === "object" ? (repUser.id ?? repUser.sale_id) : "")
      ?? "",
    ).trim();
    const repEmail = String(
      (repUser && typeof repUser === "object" ? repUser.email : "") ?? "",
    ).trim().toLowerCase();
    const matchesUser =
      (saleId && repSaleId && repSaleId === saleId)
      || (email && repEmail && repEmail === email);
    if (!matchesUser) continue;
    const accountUserId = String(rep?.account_user_id ?? "").trim();
    const memberRow = salesRows.find((r) => String(r?.account_user_id ?? r?.id ?? "").trim() === accountUserId);
    noteId(rep?.account_id ?? rep?.account?.id ?? memberRow?.account_id);
  }

  if (missingNameIds.size) {
    await Promise.all(
      [...missingNameIds].map(async (id) => {
        try {
          const headers = { Accept: "application/json" };
          if (token) headers.Authorization = `Bearer ${token}`;
          const res = await fetch(`${API_BASE}/accounts/${encodeURIComponent(id)}`, { headers });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) return;
          const row = json?.data ?? json?.account ?? json;
          const name = String(row?.name ?? row?.account_name ?? "").trim();
          if (name) nameById.set(String(id), name);
        } catch {
          /* ignore */
        }
      }),
    );
  }

  const byAccountId = new Map();

  const addAccount = (accountId, { isReplacement = false, badge = null } = {}) => {
    if (accountId == null || accountId === "") return;
    const key = String(accountId);
    const prev = byAccountId.get(key);
    // أساسي يفوز على مؤقت لنفس الأكونت؛ مؤقت يُضاف فقط لو مش موجود كأساسي
    if (prev) {
      if (prev.isReplacement && !isReplacement) {
        byAccountId.set(key, {
          ...prev,
          isReplacement: false,
          badge: membershipBadge(false),
        });
      }
      return;
    }
    byAccountId.set(key, {
      id: accountId,
      name: nameById.get(key) ?? `أكونت #${accountId}`,
      isReplacement,
      badge: badge || membershipBadge(isReplacement),
    });
  };

  for (const row of salesRows) {
    if (!memberRowMatchesSale(row, sale) && String(row?.sale_id ?? "").trim() !== saleId) {
      continue;
    }
    addAccount(row?.account_id, { isReplacement: false });
  }

  for (const id of extraIds) {
    addAccount(id, { isReplacement: false });
  }

  for (const rep of replacements) {
    const status = String(rep?.status ?? "").trim();
    // منتهي فقط يُستبعد — Active و Upcoming يدخلوا في قائمة الاختيار
    if (/expired|منته/i.test(status)) continue;

    const repUser = rep?.replacement_user ?? rep?.replacement_sale ?? rep?.replacement ?? null;
    const repSaleId = String(
      rep?.replacement_sale_id
      ?? rep?.replacementSaleId
      ?? rep?.substitute_sale_id
      ?? (repUser && typeof repUser === "object" ? (repUser.id ?? repUser.sale_id) : "")
      ?? "",
    ).trim();
    const repEmail = String(
      (repUser && typeof repUser === "object" ? repUser.email : "") ?? "",
    ).trim().toLowerCase();
    const matchesUser =
      (saleId && repSaleId && repSaleId === saleId)
      || (email && repEmail && repEmail === email);
    if (!matchesUser) continue;

    const accountUserId = String(rep?.account_user_id ?? "").trim();
    const memberRow = salesRows.find((r) => {
      const linkId = String(r?.account_user_id ?? r?.id ?? "").trim();
      return accountUserId && linkId === accountUserId;
    });
    const accountId =
      rep?.account_id
      ?? rep?.account?.id
      ?? memberRow?.account_id
      ?? null;
    if (accountId == null || accountId === "") continue;

    const isUpcoming = /upcoming|pending|قادم|قريب/i.test(status);
    addAccount(accountId, {
      isReplacement: true,
      badge: isUpcoming ? "عضو مؤقت (قريباً)" : membershipBadge(true),
    });
  }

  return [...byAccountId.values()].sort((a, b) => Number(a.id) - Number(b.id));
}

function throwLoginError(res, data) {
  const code = data?.code ?? data?.error_code;
  const msg = data?.message || data?.error;
  const msgText = String(msg ?? "");
  if (res.status >= 500) {
    throw new Error(
      msgText || "خطأ في الخادم أثناء تسجيل الدخول — حاول مرة أخرى أو تواصل مع الدعم",
    );
  }
  if (
    code === "ACCOUNT_SESSION_ACTIVE"
    || res.status === 409
    || /logged\s*in|already|جلسة|مسجّل|مسجل/i.test(msgText)
  ) {
    throw new Error(
      msgText
      || "يوجد مستخدم آخر من هذا الأكونت مسجّل دخوله حالياً. يجب أن يسجّل خروجه أولاً.",
    );
  }
  if (
    res.status === 403
    || /replacement.*active|temporary.*replacement|cannot log in right now/i.test(msgText)
  ) {
    throw new Error(
      "لا يمكن تسجيل الدخول حالياً — يوجد بديل مؤقت نشط لهذا الحساب. يرجى التواصل مع المسؤول لإنهاء فترة البديل.",
    );
  }
  if (res.status === 401) {
    throw new Error(msgText || "البريد الإلكتروني أو كلمة المرور غير صحيحة");
  }
  throw new Error(msgText || "البريد الإلكتروني أو كلمة المرور غير صحيحة");
}

function parseLoginSuccess(data) {
  const payload =
    data?.data && typeof data.data === "object" && !Array.isArray(data.data)
      ? data.data
      : data;

  const sale = payload?.sale ?? data?.sale ?? data?.user ?? data?.data;
  if (!sale?.id) {
    throw new Error(data?.message || "استجابة تسجيل الدخول غير صالحة");
  }

  const token =
    data?.token
    ?? payload?.token
    ?? data?.access_token
    ?? data?.api_token
    ?? sale?.token
    ?? sale?.api_token
    ?? sale?.access_token
    ?? null;

  const accountIdFromLogin =
    payload?.account_id
    ?? data?.account_id
    ?? data?.platform_account_id
    ?? sale?.account_id
    ?? null;

  const accountNameFromLogin = accountNameFromLoginPayload(payload, sale);

  const { password: _pw, ...saleSafe } = sale;
  const saleWithAuth = {
    ...saleSafe,
    ...(token ? { token } : {}),
    ...(accountIdFromLogin != null && accountIdFromLogin !== ""
      ? { account_id: accountIdFromLogin }
      : {}),
    ...(accountNameFromLogin ? { account_name: accountNameFromLogin } : {}),
    is_logged_in: sale.is_logged_in ?? 1,
  };

  const status = saleWithAuth.status ?? "active";
  if (!ACTIVE_STATUSES.has(status)) {
    throw new Error(STATUS_MESSAGES[status] ?? "حسابك غير مفعّل");
  }

  const loginExtras = accountIdFromLogin != null
    ? {
      account_id: accountIdFromLogin,
      ...(accountNameFromLogin ? { account_name: accountNameFromLogin } : {}),
    }
    : null;

  return {
    sale: saleWithAuth,
    message: data?.message,
    token,
    loginExtras,
    accountNameFromLogin,
  };
}


function buildLoginBody(email, password, accountId) {
  const body = {
    email: String(email).trim().toLowerCase(),
    password: String(password),
  };
  if (accountId != null && accountId !== "") {
    body.account_id = Number(accountId) || accountId;
  }
  return body;
}

/** POST /api/sales/login — لمستخدم مش مربوط بأكونت (email + password فقط) */
async function postPublicLogin(body) {
  const res = await fetch(`${API_BASE}/sales/login`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      email: body.email,
      password: body.password,
    }),
  });
  const text = await res.text();
  const data = parseJsonResponse(res, text);
  return { res, data };
}

/** POST /api/account-users/login — لمستخدم جوا أكونت (يلزم account_id) */
async function postAccountUsersLogin(body) {
  const res = await fetch(`${API_BASE}/account-users/login`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  const data = parseJsonResponse(res, text);
  return { res, data };
}

async function finishAccountLoginSession(parsed, accountNameHint = "") {
  const accountName =
    accountNameHint
    || parsed.accountNameFromLogin
    || parsed.loginExtras?.account_name
    || parsed.sale?.account_name
    || "";
  const accountSession = await buildAccountSessionMeta(
    parsed.sale,
    parsed.loginExtras,
    parsed.token,
    accountName,
  );
  const session = setSession(parsed.sale, accountSession);
  return { sale: session.sale, message: parsed.message };
}

/**
 * قرار خطوة تسجيل الدخول بعد اكتشاف الأكونتات.
 * أكثر من أكونت → اختيار دائماً (حتى الأدمن).
 */
export { decideAccountLoginMode } from "../lib/accountLoginDecision.js";

/**
 * الخطوة الأولى: /api/sales/login لأي حد مش جوا أكونت.
 * لو له أكثر من أكونت → لازم يختار قبل /api/account-users/login.
 * أدمن / مدير خدمة العملاء (أكونت واحد أو بدون) → جلسة sales/login مباشرة.
 * @returns {{ mode: 'done', sale, message } | { mode: 'pick', accounts: Array }}
 */
export async function prepareAccountLogin(email, password) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const pass = String(password);
  const { res, data } = await postPublicLogin(buildLoginBody(normalizedEmail, pass));
  const apiChoices = extractLoginAccountChoices(data);
  const apiFailed = !res.ok || data?.status === false;

  if (!apiFailed) {
    const parsed = parseLoginSuccess(data);
    const saleWithRole = await enrichSaleRoleName(parsed.sale, parsed.token);
    const { shouldLoginWithoutAccountId, roleHintFromSale } = await import("./roleService.js");

    const discovered = await discoverLoginAccountsForSale(saleWithRole, parsed.token).catch(() => []);
    const accounts = mergeLoginAccountChoices(discovered, apiChoices);
    const decision = decideAccountLoginMode({
      accounts,
      privilegedSkipAccount: shouldLoginWithoutAccountId(roleHintFromSale(saleWithRole)),
    });

    if (decision.mode === "pick") {
      return { mode: "pick", accounts: decision.accounts };
    }

    if (decision.reason === "privileged" || decision.reason === "no_account") {
      const session = setSession(saleWithRole, null);
      return { mode: "done", sale: session.sale, message: parsed.message };
    }

    if (decision.reason === "single_account") {
      const accountParsed = await verifyLoginCredentials(
        normalizedEmail,
        pass,
        decision.account.id,
      );
      const finished = await finishAccountLoginSession(accountParsed, decision.account.name);
      return { mode: "done", sale: finished.sale, message: finished.message };
    }

    const session = setSession(saleWithRole, null);
    return { mode: "done", sale: session.sale, message: parsed.message };
  }

  const accounts = mergeLoginAccountChoices(apiChoices);
  if (accounts.length > 1 || (accounts.length > 0 && needsAccountSelection(data, accounts))) {
    return { mode: "pick", accounts };
  }

  if (accounts.length === 1) {
    const accountParsed = await verifyLoginCredentials(normalizedEmail, pass, accounts[0].id);
    const finished = await finishAccountLoginSession(accountParsed, accounts[0].name);
    return { mode: "done", sale: finished.sale, message: finished.message };
  }

  throwLoginError(res, data);
}

/** يضيف role_name على الـ sale إن وُجدت من الـ payload أو من /api/roles */
async function enrichSaleRoleName(sale, token) {
  if (!sale) return sale;
  const existing =
    sale.role_name
    ?? sale.role?.role_name
    ?? sale.role?.name
    ?? (typeof sale.role === "string" ? sale.role : "");
  if (String(existing ?? "").trim()) {
    return { ...sale, role_name: String(existing).trim() };
  }

  const roleId = sale.role_id ?? sale.role?.id;
  if (roleId == null || roleId === "") return sale;

  try {
    const headers = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/roles`, { headers });
    const text = await res.text();
    const data = parseJsonResponse(res, text);
    const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
    const match = list.find((r) => String(r?.id) === String(roleId));
    const name = match?.role_name ?? match?.name ?? "";
    if (!name) return sale;
    return { ...sale, role_name: String(name) };
  } catch {
    return sale;
  }
}

/** POST /api/account-users/logout */
async function accountUsersLogout(saleId) {
  const id = String(saleId ?? "").trim();
  if (!id) return;
  try {
    await fetch(`${API_BASE}/account-users/logout`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ sale_id: id }),
    });
  } catch {
    /* ignore */
  }
}

async function buildAccountSessionMeta(sale, loginExtras, token = null, accountNameHint = "") {
  const accountId = loginExtras?.account_id ?? sale?.account_id;
  if (accountId == null || accountId === "") return null;

  let accountName = String(
    accountNameHint
    ?? loginExtras?.account_name
    ?? sale?.account_name
    ?? accountNameFromLoginPayload(null, sale)
    ?? "",
  ).trim();

  if (!accountName) {
    accountName = await resolveAccountNameById(accountId, token ?? sale?.token);
  }

  return laravelAccountSessionMeta(sale, loginExtras, accountName);
}

function laravelAccountSessionMeta(sale, loginExtras, accountName = "") {
  const accountId = loginExtras?.account_id ?? sale?.account_id;
  if (accountId == null || accountId === "") return null;

  const name = String(
    accountName
    ?? loginExtras?.account_name
    ?? sale?.account_name
    ?? "",
  ).trim();

  return {
    key: `laravel-${sale?.id ?? "sale"}`,
    accountIds: [String(accountId)],
    ...(name ? { accountName: name } : {}),
    backend: "laravel",
    localLock: false,
  };
}

/**
 * بدون account_id → POST /api/sales/login
 * مع account_id → POST /api/account-users/login
 */
export async function verifyLoginCredentials(email, password, accountId = null) {
  const body = buildLoginBody(email, password, accountId);
  const hasAccount = accountId != null && accountId !== "";
  const { res, data } = hasAccount
    ? await postAccountUsersLogin(body)
    : await postPublicLogin(body);
  const apiFailed = !res.ok || data?.status === false;
  if (apiFailed) {
    throwLoginError(res, data);
  }
  return parseLoginSuccess(data);
}

/** POST /api/send-otp — إرسال رمز التحقق عبر واتساب */
export async function sendLoginOtp(phone) {
  const normalized = normalizePhoneForOtp(phone);
  if (!normalized) throw new Error("رقم الهاتف غير صالح");

  const res = await fetch(`${API_BASE}/send-otp`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ phone: normalized }),
  });

  const text = await res.text();
  const data = parseJsonResponse(res, text);

  if (!res.ok || data?.success === false) {
    throw new Error(data?.message || "فشل إرسال رمز التحقق");
  }

  return { phone: normalized, message: data?.message };
}

/** POST /api/verify-otp — التحقق من رمز OTP */
export async function verifyOtp(phone, otp) {
  return verifyLoginOtp(phone, otp);
}

/** POST /api/send-otp — alias */
export async function sendOtp(phone) {
  return sendLoginOtp(phone);
}

/** إعادة تعيين كلمة المرور بعد التحقق من OTP */
export async function resetPasswordWithOtp({ email, phone, otp, password }) {
  const normalizedPhone = normalizePhoneForOtp(phone);
  const code = String(otp ?? "").trim();
  const pass = String(password ?? "");
  const normalizedEmail = String(email ?? "").trim().toLowerCase();

  if (!normalizedEmail) throw new Error("البريد الإلكتروني مطلوب");
  if (!normalizedPhone) throw new Error("رقم الهاتف غير صالح");
  if (!code) throw new Error("رمز التحقق مطلوب");
  if (pass.length < 8) throw new Error("كلمة المرور يجب أن تكون 8 أحرف على الأقل");

  const verified = await verifyLoginOtp(normalizedPhone, code);
  const saleId =
    verified?.sale?.id
    ?? verified?.data?.sale?.id
    ?? verified?.user?.id
    ?? verified?.data?.id;

  if (saleId) {
    const res = await fetch(`${API_BASE}/sales/${encodeURIComponent(saleId)}`, {
      method: "PUT",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ password: pass, email: normalizedEmail }),
    });
    const text = await res.text();
    const data = parseJsonResponse(res, text);
    if (!res.ok) throw new Error(data?.message || "فشل تعيين كلمة المرور");
    return data;
  }

  const res = await fetch(`${API_BASE}/sales/reset-password`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      email: normalizedEmail,
      phone: normalizedPhone,
      otp: code,
      password: pass,
    }),
  });
  const text = await res.text();
  const data = parseJsonResponse(res, text);
  if (!res.ok) throw new Error(data?.message || "فشل تعيين كلمة المرور");
  return data;
}

/** POST /api/verify-otp — التحقق من رمز OTP */
export async function verifyLoginOtp(phone, otp) {
  const normalized = normalizePhoneForOtp(phone);
  const code = String(otp ?? "").trim();
  if (!normalized) throw new Error("رقم الهاتف غير صالح");
  if (!code) throw new Error("يرجى إدخال رمز التحقق");

  const res = await fetch(`${API_BASE}/verify-otp`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ phone: normalized, otp: code }),
  });

  const text = await res.text();
  const data = parseJsonResponse(res, text);

  if (!res.ok || data?.success === false) {
    throw new Error(data?.message || "رمز التحقق غير صحيح");
  }

  return data;
}

/** حفظ جلسة المستخدم بعد التحقق من OTP */
export async function establishSession(sale) {
  const loginExtras =
    sale?.account_id != null ? { account_id: sale.account_id } : null;
  const accountSession = await buildAccountSessionMeta(
    sale,
    loginExtras,
    sale?.token,
    sale?.account_name,
  );
  return setSession(sale, accountSession);
}

export async function loginWithEmail(email, password, accountId = null, accountNameHint = "") {
  const { sale, message, loginExtras, token, accountNameFromLogin } = await verifyLoginCredentials(
    email,
    password,
    accountId,
  );
  const accountName =
    accountNameHint
    || accountNameFromLogin
    || loginExtras?.account_name
    || sale?.account_name
    || "";
  const accountSession = await buildAccountSessionMeta(sale, loginExtras, token, accountName);
  const session = setSession(sale, accountSession);
  return { sale: session.sale, message };
}

export async function logout() {
  const session = getSession();
  await accountUsersLogout(session?.sale?.id);
  await releasePlatformAccountSession(session).catch(() => {});
  clearSession();
}

/** يتحقق من الجلسة المحلية — network:false للفحص الدوري بدون طلب API */
export async function validateStoredAccountSession({ network = true } = {}) {
  const session = getSession();
  if (!session?.sale?.id) return { valid: false, session: null };

  const accountIds = session?.accountSession?.accountIds ?? [];
  const laravelLock = session?.accountSession?.backend === "laravel";

  // قفل محلي متعدد التبويبات: لو حد تاني أخذ الأكونت → اخرج
  // لو القفل اختفى فقط → أعد المطالبة بدل ما نطلّع المستخدم
  if (!laravelLock && accountIds.length) {
    try {
      validateLocalAccountSessions(accountIds, session.sale);
    } catch (error) {
      if (error?.code === "ACCOUNT_SESSION_SUPERSEDED" || error?.code === "ACCOUNT_SESSION_ACTIVE") {
        clearSession();
        return { valid: false, session: null, error };
      }
      if (error?.code === "ACCOUNT_SESSION_EXPIRED") {
        try {
          claimLocalAccountSessions(accountIds, session.sale);
        } catch (claimErr) {
          if (claimErr?.code === "ACCOUNT_SESSION_ACTIVE") {
            clearSession();
            return { valid: false, session: null, error: claimErr };
          }
        }
      }
    }
  }

  if (!network) {
    return { valid: true, session };
  }

  // تحديث بيانات السيلز بهدوء — بدون الاعتماد على is_logged_in للطرد
  try {
    const saleId = session.sale.id;
    const res = await fetch(`${API_BASE}/sales/${encodeURIComponent(saleId)}`, {
      headers: { Accept: "application/json" },
    });
    const text = await res.text();
    const data = parseJsonResponse(res, text);
    const fresh = data?.sale ?? data?.data ?? data;

    if (res.ok && fresh?.id) {
      const merged = {
        ...session.sale,
        ...fresh,
        account_id: fresh.account_id ?? session.sale.account_id,
        // نعتبر الجلسة المحلية سارية طالما المستخدم ما عملش logout
        is_logged_in: 1,
      };
      const next = setSession(merged, session.accountSession ?? null);
      return { valid: true, session: next };
    }
  } catch {
    /* offline — keep local session */
  }

  return { valid: true, session };
}

export async function sendResetEmail() {
  throw new Error("تواصل مع مدير النظام لإعادة تعيين كلمة المرور");
}

export async function changePassword(currentPassword, newPassword) {
  const session = getSession();
  const sale = session?.sale;
  if (!sale?.id || !sale?.email) throw new Error("يجب تسجيل الدخول أولاً");

  const verifyRes = await fetch(`${API_BASE}/sales/login`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ email: sale.email, password: currentPassword }),
  });
  if (!verifyRes.ok) {
    throw new Error("كلمة المرور الحالية غير صحيحة");
  }

  const res = await fetch(`${API_BASE}/sales/${encodeURIComponent(sale.id)}`, {
    method: "PUT",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ password: newPassword }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || "فشل تغيير كلمة المرور");
  }
}

export async function fetchUserProfile(uid) {
  const session = getSession();
  if (session?.sale?.id === uid) {
    return saleToProfile(session.sale);
  }

  const res = await fetch(`${API_BASE}/sales/${encodeURIComponent(uid)}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return null;

  const data = await res.json();
  const sale = data?.sale ?? data?.data ?? data;
  if (!sale?.id) return null;

  setSession(sale, session?.accountSession ?? null);
  return saleToProfile(sale);
}

export async function getIdToken() {
  const session = getSession();
  return session?.token ?? session?.sale?.token ?? null;
}
