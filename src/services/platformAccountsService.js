import { getIdToken } from "./authService.js";
import { formatAccountPhone } from "./accountRegistryService.js";
import { salesRecordToUser } from "./salesService.js";
import { extractSalePassword } from "../lib/salePasswordStore.js";
import {
  MEMBER_IN_OTHER_ACCOUNT_MESSAGE,
  MEMBER_ALREADY_IN_THIS_ACCOUNT_MESSAGE,
  assertCanAddMemberToAccount,
  isMemberAccountConflictError,
} from "../lib/accountMemberRules.js";
import { trackedRequestJson } from "../lib/trackedApi.js";

export {
  MEMBER_IN_OTHER_ACCOUNT_MESSAGE,
  MEMBER_ALREADY_IN_THIS_ACCOUNT_MESSAGE,
  isMemberAccountConflictError,
  assertCanAddMemberToAccount,
};

const API_BASE = "https://drivo1.elmoroj.com/api";

async function authHeaders(json = false) {
  const token = await getIdToken();
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers["Content-Type"] = "application/json";
  return headers;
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
    const message = data?.message || data?.error || `خطأ ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    err.data = data;
    if (res.status === 422 && isMemberAccountConflictError({ message, code: data?.code })) {
      err.message = MEMBER_IN_OTHER_ACCOUNT_MESSAGE;
      err.code = "MEMBER_ACCOUNT_CONFLICT";
    }
    throw err;
  }
  return data;
}

async function requestJson(url, options = {}, { skipTracking = false } = {}) {
  let fetchUrl = url;
  let fetchOptions = { ...options };

  if (!skipTracking) {
    const tracked = await trackedRequestJson(url, options);
    fetchUrl = tracked.url;
    fetchOptions = tracked.options;
  }

  const res = await fetch(fetchUrl, {
    ...fetchOptions,
    headers: {
      ...(await authHeaders(fetchOptions.body != null)),
      ...fetchOptions.headers,
    },
  });
  return parseResponse(res);
}

function saleIdFromAccountLink(row) {
  return String(row?.sale_id ?? row?.id ?? row?.uid ?? row?.user_id ?? "").trim();
}

function mapAccountUserApiError(message) {
  const msg = String(message ?? "").trim();
  if (/already exists in this account/i.test(msg)) {
    return MEMBER_ALREADY_IN_THIS_ACCOUNT_MESSAGE;
  }
  return msg || "فشل إضافة الموظف للأكونت";
}

/** هل الموظف مربوط بالفعل بهذا الأكونت؟ */
export async function isSaleMemberOfAccount(accountId, saleId) {
  const aid = String(accountId ?? "").trim();
  const sid = String(saleId ?? "").trim();
  if (!aid || !sid) return false;

  const [links, users] = await Promise.all([
    fetchAccountSales(accountId, { skipTracking: true }),
    fetchAccountUsers(accountId, { skipTracking: true }),
  ]);

  if (links.some((row) => saleIdFromAccountLink(row) === sid)) return true;
  return users.some((row) => saleIdFromAccountLink(row) === sid);
}

export async function assertSaleNotAlreadyInAccount(accountId, saleId) {
  const exists = await isSaleMemberOfAccount(accountId, saleId);
  if (!exists) return;
  const err = new Error(MEMBER_ALREADY_IN_THIS_ACCOUNT_MESSAGE);
  err.code = "MEMBER_ALREADY_IN_ACCOUNT";
  throw err;
}

function parseAccountsPayload(json) {
  const page = json?.data;
  if (page && Array.isArray(page.data)) {
    return {
      accounts: page.data,
      pagination: {
        currentPage: Number(page.current_page ?? 1),
        lastPage: Number(page.last_page ?? 1),
        perPage: Number(page.per_page ?? page.data.length),
        total: Number(page.total ?? page.data.length),
        nextPageUrl: page.next_page_url ?? null,
        prevPageUrl: page.prev_page_url ?? null,
      },
    };
  }
  if (Array.isArray(json?.data)) {
    return {
      accounts: json.data,
      pagination: {
        currentPage: 1,
        lastPage: 1,
        perPage: json.data.length,
        total: json.data.length,
        nextPageUrl: null,
        prevPageUrl: null,
      },
    };
  }
  if (Array.isArray(json)) {
    return {
      accounts: json,
      pagination: {
        currentPage: 1,
        lastPage: 1,
        perPage: json.length,
        total: json.length,
        nextPageUrl: null,
        prevPageUrl: null,
      },
    };
  }
  return {
    accounts: [],
    pagination: {
      currentPage: 1,
      lastPage: 1,
      perPage: 0,
      total: 0,
      nextPageUrl: null,
      prevPageUrl: null,
    },
  };
}

/** GET /api/accounts?page=N — صفحة واحدة مع بيانات الترقيم */
export async function fetchPlatformAccountsPage(page = 1) {
  const pageNum = Math.max(1, Number(page) || 1);
  const qs = pageNum > 1 ? `?page=${encodeURIComponent(pageNum)}` : "";
  const json = await requestJson(`${API_BASE}/accounts${qs}`);
  return parseAccountsPayload(json);
}

/** GET /api/accounts — كل الصفحات (افتراضياً) أو صفحة واحدة */
export async function fetchPlatformAccounts({ all = true, page = 1 } = {}) {
  const first = await fetchPlatformAccountsPage(page);
  if (!all) return first.accounts;

  const merged = [...first.accounts];
  const { lastPage, currentPage } = first.pagination;
  if (lastPage <= currentPage) return merged;

  for (let p = currentPage + 1; p <= lastPage; p += 1) {
    const next = await fetchPlatformAccountsPage(p);
    merged.push(...next.accounts);
  }
  return merged;
}

/** POST /api/accounts */
export async function createPlatformAccount({ name, account_number } = {}) {
  const json = await requestJson(`${API_BASE}/accounts`, {
    method: "POST",
    body: JSON.stringify({
      name: String(name ?? "").trim(),
      account_number: String(account_number ?? "").trim(),
    }),
  });
  return json?.data ?? json;
}

/** PUT /api/accounts/{id} */
export async function updatePlatformAccount(accountId, { name, account_number } = {}) {
  const id = String(accountId ?? "").trim();
  if (!id) throw new Error("معرّف الأكونت غير صالح");
  const body = {};
  if (name !== undefined) body.name = String(name).trim();
  if (account_number !== undefined) body.account_number = String(account_number).trim();
  const json = await requestJson(`${API_BASE}/accounts/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
  return json?.data ?? json;
}

/** DELETE /api/accounts/{id} */
export async function deletePlatformAccount(accountId) {
  const id = String(accountId ?? "").trim();
  if (!id) throw new Error("معرّف الأكونت غير صالح");
  return requestJson(`${API_BASE}/accounts/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** GET /api/accounts/{id}/users */
export async function fetchAccountUsers(accountId, { skipTracking = false } = {}) {
  const id = String(accountId ?? "").trim();
  if (!id) return [];
  const json = await requestJson(
    `${API_BASE}/accounts/${encodeURIComponent(id)}/users`,
    {},
    { skipTracking },
  );
  const rows = json?.data;
  return Array.isArray(rows) ? rows : [];
}

/** GET /api/account-sales — كل الربطات أو أعضاء أكونت واحد */
export async function fetchAccountSales(accountId = null, { skipTracking = false } = {}) {
  const qs =
    accountId != null && accountId !== ""
      ? `?account_id=${encodeURIComponent(accountId)}`
      : "";
  const json = await requestJson(
    `${API_BASE}/account-sales${qs}`,
    {},
    { skipTracking },
  );
  const rows = json?.data;
  return Array.isArray(rows) ? rows : [];
}

/**
 * POST /api/account-users
 * الجسم: account_id + sale_id فقط — بدون sales_id (skipTracking)
 */
export async function addAccountUser({ account_id, sale_id } = {}) {
  const accountId = account_id != null && account_id !== "" ? Number(account_id) || account_id : null;
  const saleId = String(sale_id ?? "").trim();
  if (!accountId) throw new Error("معرّف الأكونت غير صالح");
  if (!saleId) throw new Error("معرّف الموظف غير صالح");

  await assertSaleNotAlreadyInAccount(accountId, saleId);

  const json = await requestJson(
    `${API_BASE}/account-users`,
    {
      method: "POST",
      body: JSON.stringify({
        account_id: accountId,
        sale_id: saleId,
      }),
    },
    { skipTracking: true },
  );

  if (json?.status === false) {
    throw new Error(mapAccountUserApiError(json?.message));
  }

  return json?.data ?? json;
}

/** تحقق: الموظف ليس عضواً في أكونت آخر */
export function validateMemberCanJoinAccount(options) {
  assertCanAddMemberToAccount(options);
}

/** DELETE /api/account-users/{id} */
export async function deleteAccountUser(linkId) {
  const id = String(linkId ?? "").trim();
  if (!id) throw new Error("معرّف الربط غير صالح");
  return requestJson(`${API_BASE}/account-users/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** يحوّل سجل API + أعضاء إلى شكل واجهة الأكونتات */
export function mapPlatformAccountRow(account, accountUsers = [], salesList = []) {
  const acc = account ?? {};
  const apiAccountId = acc.id;
  const accountName = acc.name ?? "";
  const accountNumber = acc.account_number ?? "";

  const salesById = new Map(
    (Array.isArray(salesList) ? salesList : []).map((s) => [String(s.id), s]),
  );

  const members = (Array.isArray(accountUsers) ? accountUsers : []).map((row) => {
    const saleId = String(row.sale_id ?? "");
    const sale = salesById.get(saleId);
    const base = sale
      ? salesRecordToUser(sale)
      : {
        uid: saleId,
        id: saleId,
        fullName: row.name ?? saleId,
        name: row.name ?? "",
        email: row.email ?? "",
        phone: row.phone ?? "",
        status: row.status ?? "active",
      };
    return {
      ...base,
      password: extractSalePassword(sale ?? base),
      linkId: row.id ?? row.account_user_id,
      accountUserId: row.id ?? row.account_user_id,
      apiAccountId,
      accountName,
      accountNumber,
    };
  });

  const first = members[0];
  return {
    accountKey: `api-${apiAccountId}`,
    apiAccountId,
    accountName,
    accountNumber,
    accountPhoneDisplay: formatAccountPhone(accountNumber),
    accountLabel: accountName || formatAccountPhone(accountNumber),
    members,
    memberCount: members.length,
    uid: first?.uid ?? first?.id,
    id: first?.id,
    fullName: accountName,
    email: first?.email,
    phone: accountNumber,
  };
}

/** تحميل كل الأكونتات مع أعضائها (أعضاء من /account-sales) */
export async function loadPlatformAccountsWithMembers(salesList = []) {
  const [accounts, allLinks] = await Promise.all([
    fetchPlatformAccounts(),
    fetchAccountSales(),
  ]);

  const linksByAccount = new Map();
  for (const row of allLinks) {
    const aid = row?.account_id;
    if (aid == null || aid === "") continue;
    const key = String(aid);
    if (!linksByAccount.has(key)) linksByAccount.set(key, []);
    linksByAccount.get(key).push(row);
  }

  return accounts.map((acc) => {
    const users = linksByAccount.get(String(acc.id)) ?? [];
    return mapPlatformAccountRow(acc, users, salesList);
  });
}
