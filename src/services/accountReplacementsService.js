import { getIdToken } from "./authService.js";
import { fetchSalesById } from "./salesService.js";
import { trackedRequestJson } from "../lib/trackedApi.js";

const API_BASE = "/api";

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
    throw new Error(data?.message || data?.error || `خطأ ${res.status}`);
  }
  return data;
}

async function requestJson(url, options = {}) {
  const tracked = await trackedRequestJson(url, options);
  const res = await fetch(tracked.url, {
    ...tracked.options,
    headers: {
      ...(await authHeaders(tracked.options.body != null)),
      ...tracked.options.headers,
    },
  });
  return parseResponse(res);
}

/** datetime-local أو Date → "YYYY-MM-DD HH:mm:ss" */
export function formatDateTimeForApi(value) {
  if (value == null || value === "") return "";
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(raw)) return `${raw}:00`;
  const tIdx = raw.indexOf("T");
  if (tIdx > 0) {
    const datePart = raw.slice(0, tIdx);
    let timePart = raw.slice(tIdx + 1);
    if (timePart.length === 5) timePart = `${timePart}:00`;
    if (timePart.length === 8) return `${datePart} ${timePart}`;
    if (timePart.length > 8) timePart = timePart.slice(0, 8);
    return `${datePart} ${timePart}`;
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** API → قيمة datetime-local */
export function apiDateTimeToInputValue(value) {
  if (!value) return "";
  const raw = String(value).trim();
  if (raw.includes("T")) return raw.slice(0, 16);
  const m = raw.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})(?::\d{2})?/);
  if (m) return `${m[1]}T${m[2]}`;
  const d = new Date(raw.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function extractList(json) {
  const page = json?.data;
  if (page?.data && Array.isArray(page.data)) return page.data;
  if (Array.isArray(json?.data)) return json.data;
  if (Array.isArray(json)) return json;
  return [];
}

/** GET /api/account-replacements */
export async function fetchAccountReplacements() {
  const json = await requestJson(`${API_BASE}/account-replacements`);
  return extractList(json);
}

/** GET /api/account-replacements/{id} */
export async function fetchAccountReplacement(replacementId) {
  const id = String(replacementId ?? "").trim();
  if (!id) throw new Error("معرّف البديل غير صالح");
  const json = await requestJson(`${API_BASE}/account-replacements/${encodeURIComponent(id)}`);
  return json?.data ?? json;
}

/** POST /api/account-replacements */
export async function createAccountReplacement({
  account_user_id,
  replacement_sale_id,
  start_date,
  end_date,
}) {
  const json = await requestJson(`${API_BASE}/account-replacements`, {
    method: "POST",
    body: JSON.stringify({
      account_user_id: Number(account_user_id) || account_user_id,
      replacement_sale_id: String(replacement_sale_id ?? "").trim(),
      start_date: formatDateTimeForApi(start_date),
      end_date: formatDateTimeForApi(end_date),
    }),
  });
  return json?.data ?? json;
}

/** PUT /api/account-replacements/{id} — نفس شكل Postman */
export async function updateAccountReplacement(replacementId, payload) {
  const id = String(replacementId ?? "").trim();
  if (!id) throw new Error("معرّف البديل غير صالح");
  const body = {
    account_user_id: Number(payload.account_user_id) || payload.account_user_id,
    replacement_sale_id: String(payload.replacement_sale_id ?? "").trim(),
    start_date: formatDateTimeForApi(payload.start_date),
    end_date: formatDateTimeForApi(payload.end_date),
  };
  const json = await requestJson(`${API_BASE}/account-replacements/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
  return json?.data ?? json;
}

/** DELETE /api/account-replacements/{id} */
export async function deleteAccountReplacement(replacementId) {
  const id = String(replacementId ?? "").trim();
  if (!id) throw new Error("معرّف البديل غير صالح");
  return requestJson(`${API_BASE}/account-replacements/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

function parseReplacementEndMs(row) {
  const raw = row?.endDateApi ?? row?.end_date ?? row?.toDate;
  if (!raw) return 0;
  const s = String(raw).trim();
  const d = s.includes("T") ? new Date(s) : new Date(s.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

export function isReplacementExpired(row, nowMs = Date.now()) {
  const endMs = parseReplacementEndMs(row);
  return endMs > 0 && endMs <= nowMs;
}

async function purgeExpiredReplacements(rows = []) {
  const now = Date.now();
  const active = [];
  for (const row of rows) {
    if (isReplacementExpired(row, now)) {
      const id = row?.id ?? row?.apiId;
      if (id != null && id !== "") {
        try {
          await deleteAccountReplacement(id);
        } catch {
          /* ignore */
        }
      }
      continue;
    }
    active.push(row);
  }
  return active;
}

function pickReplacementFields(row) {
  const r = row ?? {};
  const nested = r.replacement_sale ?? r.replacement_user ?? r.replacement ?? r.substitute ?? null;
  const saleId = String(
    r.replacement_sale_id
    ?? r.replacementSaleId
    ?? r.substitute_sale_id
    ?? r.substitute_id
    ?? nested?.sale_id
    ?? nested?.id
    ?? "",
  ).trim();
  const name = String(
    r.replacement_name
    ?? r.replacement_sale_name
    ?? nested?.name
    ?? "",
  ).trim();
  return { saleId, name };
}

function findSaleInList(salesUsers, saleId) {
  const key = String(saleId ?? "").trim();
  if (!key) return null;
  return (Array.isArray(salesUsers) ? salesUsers : []).find(
    (s) =>
      String(s.id) === key
      || String(s.sale_id) === key
      || String(s.uid) === key,
  );
}

/** يدمج سجل القائمة مع GET التفصيلي (القائمة أحياناً لا تُرجع replacement_sale_id) */
export async function enrichReplacementRow(row) {
  const id = row?.id;
  if (id == null || id === "") return row ?? {};
  const { saleId } = pickReplacementFields(row);
  if (saleId) return row ?? {};
  try {
    const full = await fetchAccountReplacement(id);
    return { ...(row ?? {}), ...(full ?? {}) };
  } catch {
    return row ?? {};
  }
}
/** بدائل مرتبطة بأعضاء أكونت (حسب account_user_id) */
export async function fetchReplacementsForAccountMembers(members = []) {
  const linkIds = new Set(
    (Array.isArray(members) ? members : [])
      .map((m) => Number(m.linkId ?? m.accountUserId))
      .filter((n) => Number.isFinite(n) && n > 0),
  );
  if (!linkIds.size) return [];
  const all = await fetchAccountReplacements().catch(() => []);
  const filtered = all.filter((row) => linkIds.has(Number(row.account_user_id)));
  const enriched = await Promise.all(filtered.map((row) => enrichReplacementRow(row)));
  return purgeExpiredReplacements(enriched);
}

export function mapReplacementToUiRow(row, members = [], salesUsers = []) {
  const r = row ?? {};
  const accountUserId = Number(r.account_user_id);
  const replacedMember = (members || []).find(
    (m) => Number(m.linkId ?? m.accountUserId) === accountUserId,
  );
  const { saleId, name: apiName } = pickReplacementFields(r);
  let substituteName = apiName || saleId;
  const subMember = (members || []).find(
    (m) => String(m.uid ?? m.id) === saleId || String(m.linkId) === saleId,
  );
  if (subMember) {
    substituteName = subMember.fullName || subMember.name || substituteName;
  } else if (!apiName) {
    const sale = findSaleInList(salesUsers, saleId);
    if (sale?.name) substituteName = sale.name;
  }

  return {
    id: r.id,
    apiId: r.id,
    accountUserId,
    replacementSaleId: saleId,
    userId: replacedMember?.uid ?? replacedMember?.id,
    userName: replacedMember?.fullName || replacedMember?.name || `موظف #${accountUserId}`,
    substituteId: saleId,
    substituteName: substituteName || saleId,
    fromDate: apiDateTimeToInputValue(r.start_date),
    startDateApi: r.start_date,
    toDate: apiDateTimeToInputValue(r.end_date),
    endDateApi: r.end_date,
  };
}

/** اسم البديل من القائمة المحلية أو GET /sales/{id} */
export async function resolveReplacementDisplay(row, members = [], salesUsers = []) {
  const merged = await enrichReplacementRow(row);
  const ui = mapReplacementToUiRow(merged, members, salesUsers);
  const saleId = ui.replacementSaleId;
  if (!saleId) return ui;
  if (ui.substituteName && ui.substituteName !== saleId) return ui;

  const local = findSaleInList(salesUsers, saleId);
  if (local?.name) {
    ui.substituteName = local.name;
    return ui;
  }

  try {
    const remote = await fetchSalesById(saleId);
    ui.substituteName = remote?.name ?? saleId;
  } catch {
    ui.substituteName = saleId;
  }
  return ui;
}
