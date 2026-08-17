import { tripStatusDisplayBadge } from "../lib/tripWithoutStatus.js";
import { getIdToken } from "./authService.js";
import { fetchApiActorContext, appendApiActorToFormData } from "../lib/assignmentContext.js";
import {
  fetchAccountScopedCustomers,
  resolveCurrentSaleIdForScope,
} from "./accountScopeService.js";
import { shouldBypassAccountSaleScope } from "./roleService.js";

const API_BASE = "/api";

async function customerApiHeaders(json = false) {
  const headers = { Accept: "application/json" };
  try {
    const token = await getIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    /* ignore */
  }
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

/** sales_id / sale_id للموظف الحالي — account_id اختياري (أكونت المنصة فقط) */
async function resolveCustomerActorFields(overrides = {}) {
  const actor = await fetchApiActorContext();
  const sales_id = String(
    overrides.sales_id ?? overrides.sale_id ?? actor.sales_id ?? "",
  ).trim();
  if (!sales_id) {
    throw new Error("لا يمكن تحديد الموظف — سجّل الدخول مرة أخرى");
  }
  const rawAccount = overrides.account_id ?? actor.account_id ?? null;
  const account_id =
    rawAccount != null && rawAccount !== "" ? String(rawAccount) : null;
  return { sales_id, sale_id: sales_id, account_id };
}

function appendCustomerActorFields(fd, actorFields) {
  appendApiActorToFormData(fd, {}, {
    sales_id: actorFields.sales_id,
    account_id: actorFields.account_id ?? undefined,
  });
}

export function formatGenderLabel(g) {
  if (g === "male" || g === "ذكر") return "ذكر";
  if (g === "female" || g === "أنثى") return "أنثى";
  return g || "—";
}

export function genderToApi(g) {
  if (g === "ذكر" || g === "male") return "male";
  if (g === "أنثى" || g === "female") return "female";
  if (!g || g === "--" || g === "—") return "male";
  return g;
}

function mapApiNote(note) {
  return {
    id: note.id?.toString() || `${Date.now()}-${Math.random()}`,
    author: note.author || "إداري",
    date: note.note_date || note.created_at || "",
    content: note.message || note.content || "",
  };
}

export function mapCustomerRecord(item) {
  if (!item) return null;
  return {
    id: item.id != null ? String(item.id) : item.id,
    name: item.full_name || item.name || item.customer_name || "—",
    full_name: item.full_name || item.name || item.customer_name || "—",
    phone: item.phone || "",
    address: item.address || "",
    gender: item.gender || "",
    nationality: item.nationality || item.customer_nationality || "سعودي",
  };
}

/** يطابق راكب الرحلة بعميل من القائمة عبر الهاتف أو الاسم */
export function findCustomerIdByPassenger(passenger, customers = []) {
  if (!passenger || !customers.length) return null;

  const phone = String(passenger.phone ?? "").replace(/\D/g, "");
  if (phone) {
    const byPhone = customers.find(
      (c) => String(c.phone ?? "").replace(/\D/g, "") === phone
    );
    if (byPhone?.id != null) return String(byPhone.id);
  }

  const name = String(passenger.name ?? passenger.full_name ?? "").trim().toLowerCase();
  if (name && name !== "—") {
    const matches = customers.filter(
      (c) => String(c.full_name ?? c.name ?? "").trim().toLowerCase() === name
    );
    if (matches.length === 1) return String(matches[0].id);
  }

  return null;
}

function mapApiErrorMessage(json, fallback) {
  const msg = json?.message || json?.error || fallback;
  if (/customer not found/i.test(msg)) return "العميل غير موجود في النظام";
  return msg;
}

function normalizeCustomerList(json) {
  if (Array.isArray(json)) {
    return json.map(mapCustomerRecord).filter(Boolean);
  }
  if (Array.isArray(json?.customers)) {
    return json.customers.map(mapCustomerRecord).filter(Boolean);
  }
  if (Array.isArray(json?.data)) {
    return json.data.map(mapCustomerRecord).filter(Boolean);
  }
  return [];
}

/** GET /api/customers-details/{id} */
export async function fetchCustomerDetails(customerId) {
  const id = String(customerId ?? "").trim();
  if (!id) throw new Error("معرّف العميل غير صالح");

  const res = await fetch(`${API_BASE}/customers-details/${encodeURIComponent(id)}`, {
    headers: { Accept: "application/json" },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(mapApiErrorMessage(json, `فشل جلب بيانات العميل (${res.status})`));
  }
  const raw = json.customer ?? json;
  if (!raw) throw new Error("العميل غير موجود");

  const customer = mapCustomerRecord(raw);
  customer.rating = Number(raw.rating || 5);
  customer.status = "نشط";
  customer.trips = {
    total: Number(raw.total_trips || 0),
    active: Number(raw.active_trips || 0),
    completed: Number(raw.completed_trips || 0),
    cancelled: Number(raw.cancelled_trips || 0),
    paused: Number(raw.pending_trips || 0),
  };
  customer.tripHistory = Array.isArray(raw.trips)
    ? raw.trips.map((t) => {
        const statusBadge = tripStatusDisplayBadge(t.trip_status ?? t.status);
        return {
        id: `#${t.id}`,
        from: t.from ?? t.start_location ?? t.pickup ?? "—",
        to: t.to ?? t.end_location ?? t.dropoff ?? "—",
        date: t.trip_date || t.start_date || "",
        status: statusBadge.label,
        statusColor: statusBadge.color,
        totalPrice: t.total_price,
        amountPaid: t.amount_paid,
        tripType: t.trip_type,
      };
      })
    : [];

  return customer;
}

/** GET /api/customer-notes/{id} */
export async function fetchCustomerNotes(customerId) {
  try {
    const res = await fetch(`${API_BASE}/customer-notes/${customerId}`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.notes) ? data.notes.map(mapApiNote) : [];
  } catch {
    return [];
  }
}

/** POST /api/customers/update/{id} — JSON فقط (حقول العميل فقط؛ بدون توكن يحقن sale_id) */
export async function updateCustomer(
  id,
  {
    name,
    phone,
    address,
    gender,
    nationality,
  } = {},
) {
  const nationalityValue = String(nationality ?? "").trim();
  const safeNationality =
    !nationalityValue || nationalityValue === "--" || nationalityValue === "—"
      ? "سعودية"
      : nationalityValue;

  // الـ API يتوقع الجنس بالعربي (ذكر/أنثى) حسب عقود الـ API
  const genderLabel = formatGenderLabel(gender);
  const safeGender =
    genderLabel === "أنثى" || genderLabel === "ذكر" ? genderLabel : "ذكر";

  const body = {
    full_name: String(name ?? "").trim(),
    phone: String(phone ?? "").trim(),
    customer_nationality: safeNationality,
    gender: safeGender,
  };
  if (address != null && String(address).trim() !== "") {
    body.address = String(address).trim();
  }

  // بدون Authorization: بعض الـ middleware يضيف sale_id لـ $request->all()
  // فيحاول التحديث عمود غير موجود في جدول customers → 500
  const res = await fetch(`${API_BASE}/customers/update/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const rawText = await res.text().catch(() => "");
  let json = {};
  try {
    json = rawText ? JSON.parse(rawText) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    const sqlHint = /Unknown column ['`](\w+)['`]/i.exec(rawText || json?.message || "");
    const detail =
      json?.message
      || json?.error
      || (json?.errors ? Object.values(json.errors).flat().join(" — ") : null)
      || (sqlHint ? `حقل غير مدعوم في تحديث العميل: ${sqlHint[1]}` : null)
      || `فشل تحديث العميل (${res.status})`;
    throw new Error(detail);
  }
  const customer = json.customer || json.data || json;
  return mapCustomerRecord({
    ...customer,
    full_name: customer.full_name ?? name,
    phone: customer.phone ?? phone,
    address: customer.address ?? address,
    gender: customer.gender ?? gender,
    nationality: customer.customer_nationality ?? nationality,
  });
}

/** DELETE /api/customers/{id} — مع sale_id / sales_id و account_id اختياري */
export async function deleteCustomer(id, { sales_id, sale_id, account_id } = {}) {
  const actorFields = await resolveCustomerActorFields({
    sales_id: sales_id ?? sale_id,
    account_id,
  });
  const qs = new URLSearchParams();
  qs.set("sales_id", actorFields.sales_id);
  qs.set("sale_id", actorFields.sale_id);
  if (actorFields.account_id) qs.set("account_id", actorFields.account_id);

  const res = await fetch(
    `${API_BASE}/customers/${encodeURIComponent(id)}?${qs.toString()}`,
    {
      method: "DELETE",
      headers: await customerApiHeaders(),
    },
  );
  if (!res.ok && res.status !== 204) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json?.message || json?.error || `فشل حذف العميل (${res.status})`);
  }
}

/**
 * أدمن / مدير العملاء / مدير خدمة العملاء / مدير → GET /api/Allcustomers
 * باقي الأدوار → POST /api/account/customers بـ sale_id
 */
export async function fetchCustomersList() {
  if (await shouldBypassAccountSaleScope()) {
    const res = await fetch(`${API_BASE}/Allcustomers`, {
      headers: { Accept: "application/json" },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.message || json?.error || `فشل جلب العملاء (${res.status})`);
    }
    return normalizeCustomerList(json);
  }

  const saleId = await resolveCurrentSaleIdForScope().catch(() => "");
  if (!saleId) {
    throw new Error("لا يوجد sale_id لجلب عملاء الأكونت");
  }
  const scoped = await fetchAccountScopedCustomers(saleId);
  return (Array.isArray(scoped) ? scoped : []).map(mapCustomerRecord).filter(Boolean);
}

/** POST /api/customers — form-data كما في Postman */
export async function createCustomer({
  name,
  phone,
  address,
  city,
  gender,
  nationality,
  sales_id: salesIdOverride,
  sale_id: saleIdOverride,
  account_id: accountIdOverride,
} = {}) {
  const actorFields = await resolveCustomerActorFields({
    sales_id: salesIdOverride ?? saleIdOverride,
    account_id: accountIdOverride,
  });

  const fd = new FormData();
  fd.append("full_name", String(name ?? "").trim());
  fd.append("phone", String(phone ?? "").trim());
  fd.append("customer_nationality", String(nationality || "سعودية").trim());
  fd.append("gender", genderToApi(gender));
  const cityValue = String(city ?? address ?? "").trim();
  if (cityValue) fd.append("city", cityValue);
  appendCustomerActorFields(fd, actorFields);

  const res = await fetch(`${API_BASE}/customers`, {
    method: "POST",
    headers: await customerApiHeaders(),
    body: fd,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error || `فشل إضافة العميل (${res.status})`);
  }
  const created = json.data ?? json.customer ?? json;
  return mapCustomerRecord({
    ...created,
    full_name: created.full_name ?? name,
    phone: created.phone ?? phone,
    gender: created.gender ?? gender,
    customer_nationality: created.customer_nationality ?? nationality,
    address: cityValue || created.address || created.city,
  });
}
