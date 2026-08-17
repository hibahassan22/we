import { trackedFetch } from "../lib/trackedApi.js";

const API_BASE = "/api";
const ORDER_STORAGE_KEY = "drivo_nationality_order_ids";

function asList(json) {
  if (Array.isArray(json?.nationalities)) return json.nationalities;
  if (Array.isArray(json?.data)) return json.data;
  if (Array.isArray(json)) return json;
  return [];
}

export function getNationalityName(item) {
  return String(item?.name ?? item?.nationality ?? item?.title ?? "").trim();
}

function readSortOrder(item) {
  const raw = item?.sort_order ?? item?.order ?? item?.position ?? item?.display_order;
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function normalizeNationality(item) {
  if (!item) return null;
  const name = getNationalityName(item);
  if (!name) return null;
  return {
    id: item.id ?? name,
    name,
    sort_order: readSortOrder(item),
    created_at: item.created_at ?? null,
    updated_at: item.updated_at ?? null,
  };
}

export function getSavedNationalityOrderIds() {
  try {
    const raw = localStorage.getItem(ORDER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((id) => String(id)).filter(Boolean);
  } catch {
    return [];
  }
}

export function saveNationalityOrderIds(ids = []) {
  const clean = (Array.isArray(ids) ? ids : []).map((id) => String(id)).filter(Boolean);
  try {
    localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* ignore quota / private mode */
  }
  return clean;
}

/** يرتّب القائمة حسب sort_order من الـ API إن وُجد، وإلا حسب الترتيب المحفوظ محلياً */
export function applyNationalityOrder(list = []) {
  const items = Array.isArray(list) ? list.filter(Boolean) : [];
  if (!items.length) return [];

  const hasApiOrder = items.some((n) => n.sort_order != null);
  if (hasApiOrder) {
    return [...items].sort((a, b) => {
      const ao = a.sort_order ?? Number.MAX_SAFE_INTEGER;
      const bo = b.sort_order ?? Number.MAX_SAFE_INTEGER;
      if (ao !== bo) return ao - bo;
      return String(a.name).localeCompare(String(b.name), "ar");
    });
  }

  const order = getSavedNationalityOrderIds();
  if (!order.length) return items;

  const byId = new Map(items.map((n) => [String(n.id), n]));
  const sorted = [];
  for (const id of order) {
    const hit = byId.get(id);
    if (hit) {
      sorted.push(hit);
      byId.delete(id);
    }
  }
  for (const n of items) {
    if (byId.has(String(n.id))) sorted.push(n);
  }
  return sorted;
}

/** GET /api/nationalities */
export async function fetchNationalities(signal) {
  const res = await fetch(`${API_BASE}/nationalities`, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) throw new Error(`فشل تحميل الجنسيات (${res.status})`);
  const json = await res.json();
  const list = asList(json).map(normalizeNationality).filter(Boolean);
  return applyNationalityOrder(list);
}

/** أسماء فقط للقوائم المنسدلة */
export async function fetchNationalityNames(signal) {
  const list = await fetchNationalities(signal);
  return list.map((n) => n.name);
}

/** يحفظ ترتيب السحب محلياً (الـ API لا يدعم /nationalities/reorder) */
export async function reorderNationalities(orderedIds) {
  return saveNationalityOrderIds(orderedIds);
}

/** POST /api/nationalities */
export async function createNationality(name) {
  const res = await trackedFetch(`${API_BASE}/nationalities`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ name: String(name ?? "").trim() }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error || `فشل إضافة الجنسية (${res.status})`);
  }
  const created = normalizeNationality(json?.nationality ?? json?.data ?? json);
  if (created?.id != null) {
    const order = getSavedNationalityOrderIds();
    if (order.length && !order.includes(String(created.id))) {
      saveNationalityOrderIds([...order, created.id]);
    }
  }
  return created;
}

/** PUT /api/nationalities/{id} */
export async function updateNationality(id, name) {
  const res = await trackedFetch(`${API_BASE}/nationalities/${id}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ name: String(name ?? "").trim() }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error || `فشل تعديل الجنسية (${res.status})`);
  }
  return normalizeNationality(json?.nationality ?? json?.data ?? json);
}

/** DELETE /api/nationalities/{id} */
export async function deleteNationality(id) {
  const res = await trackedFetch(`${API_BASE}/nationalities/${id}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json?.message || json?.error || `فشل حذف الجنسية (${res.status})`);
  }
  const order = getSavedNationalityOrderIds();
  if (order.length) {
    saveNationalityOrderIds(order.filter((x) => x !== String(id)));
  }
  return true;
}
