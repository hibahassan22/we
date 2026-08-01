import { getIdToken } from "./authService.js";
import { formatAccountPhone } from "./accountRegistryService.js";
import { salesRecordToUser } from "./salesService.js";
import {
  MEMBER_IN_OTHER_ACCOUNT_MESSAGE,
  assertCanAddMemberToAccount,
  isMemberAccountConflictError,
} from "../lib/accountMemberRules.js";

export {
  MEMBER_IN_OTHER_ACCOUNT_MESSAGE,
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

async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(await authHeaders(options.body != null)),
      ...options.headers,
    },
  });
  return parseResponse(res);
}

/** GET /api/accounts */
export async function fetchPlatformAccounts() {
  const json = await requestJson(`${API_BASE}/accounts`);
  const page = json?.data;
  if (page?.data && Array.isArray(page.data)) return page.data;
  if (Array.isArray(json?.data)) return json.data;
  if (Array.isArray(json)) return json;
  return [];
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
export async function fetchAccountUsers(accountId) {
  const id = String(accountId ?? "").trim();
  if (!id) return [];
  const json = await requestJson(`${API_BASE}/accounts/${encodeURIComponent(id)}/users`);
  const rows = json?.data;
  return Array.isArray(rows) ? rows : [];
}

/** POST /api/account-users */
export async function addAccountUser({ account_id, sale_id } = {}) {
  const json = await requestJson(`${API_BASE}/account-users`, {
    method: "POST",
    body: JSON.stringify({
      account_id: Number(account_id) || account_id,
      sale_id: String(sale_id ?? "").trim(),
    }),
  });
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
      linkId: row.id,
      accountUserId: row.id,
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

/** تحميل كل الأكونتات مع أعضائها */
export async function loadPlatformAccountsWithMembers(salesList = []) {
  const accounts = await fetchPlatformAccounts();
  return Promise.all(
    accounts.map(async (acc) => {
      const users = await fetchAccountUsers(acc.id);
      return mapPlatformAccountRow(acc, users, salesList);
    }),
  );
}
