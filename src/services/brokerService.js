import { normalizeMediaUrl } from "../lib/driverMedia.js";
import { getIdToken } from "./authService.js";

const API_BASE = "/api";

function asList(json) {
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.data)) return json.data;
  if (Array.isArray(json?.brokers)) return json.brokers;
  return [];
}

export function generateBrokerCode() {
  const n = Math.floor(1000 + Math.random() * 9000);
  return `MED-${n}#`;
}

/** UI label ↔ API value */
export function commissionTypeToApi(value) {
  const v = String(value ?? "").trim().toLowerCase();
  if (v === "نقدي" || v === "cash") return "cash";
  if (v === "نسبة مئوية" || v === "percent" || v === "percentage") return "percent";
  return "cash";
}

export function commissionTypeFromApi(value) {
  const v = String(value ?? "").trim().toLowerCase();
  if (v === "cash" || v === "نقدي") return "نقدي";
  return "نسبة مئوية";
}

/** هاتف الواجهة (10 أرقام تبدأ بـ 5) → صيغة API 9665xxxxxxxxx */
export function brokerPhoneToApi(phone) {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("966")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10 && digits.startsWith("5")) return `966${digits}`;
  if (digits.length === 9 && digits.startsWith("5")) return `966${digits}`;
  return digits ? `966${digits}` : "";
}

export function normalizeBroker(item) {
  if (!item) return null;
  const rawImage =
    item.national_id_image ??
    item.national_id_image_url ??
    item.photo_url ??
    item.image_url ??
    item.photo ??
    "";
  const rawPath = typeof rawImage === "string" ? rawImage.trim() : "";
  const photoUrl = normalizeMediaUrl(rawPath);

  return {
    id: item.id,
    name: item.name ?? item.full_name ?? "",
    last_name: item.last_name ?? "",
    phone: item.phone ?? "",
    email: item.email ?? "",
    address: item.address ?? item.city ?? "",
    broker_code: item.code ?? item.broker_code ?? generateBrokerCode(),
    code: item.code ?? item.broker_code ?? "",
    commission: Number(item.commission ?? item.commission_percent ?? item.commission_value ?? 0) || 0,
    commission_type: commissionTypeFromApi(item.commission_type),
    balance: Number(item.balance ?? item.wallet ?? 0) || 0,
    completed_trips: Number(item.completed_trips ?? item.completed_trips_count ?? 0) || 0,
    trips_count: Number(item.trips_count ?? 0) || 0,
    active_trips: Number(item.active_trips ?? item.active_trips_count ?? item.trips_count ?? 0) || 0,
    clients_count: Number(item.clients_count ?? item.total_clients ?? 0) || 0,
    nationality: item.nationality ?? "",
    identity_number: item.national_id ?? item.identity_number ?? item.id_number ?? "",
    national_id: item.national_id ?? item.identity_number ?? item.id_number ?? "",
    national_id_image: photoUrl,
    national_id_image_raw: rawPath,
    photo_url: photoUrl,
    driver_id: item.driver_id ?? item.driverId ?? item.driver?.id ?? null,
    is_driver_broker: Boolean(
      item.driver_id ?? item.driverId ?? item.driver?.id ??
      item.is_driver ?? item.from_driver ??
      (String(item.type ?? item.broker_type ?? "").toLowerCase() === "driver")
    ),
    bank_name: item.bank_name ?? "",
    account_owner: item.account_holder_name ?? item.account_owner ?? "",
    account_holder_name: item.account_holder_name ?? item.account_owner ?? "",
    account_number: item.account_number ?? item.bank_account_number ?? "",
    status: item.status ?? "active",
    notes: item.notes ?? "",
  };
}

function appendFormData(fd, key, value) {
  if (value == null || value === "") return;
  fd.append(key, value instanceof File ? value : String(value));
}

/** يبني FormData حسب عقد الـ API */
export function buildBrokerFormData(payload) {
  const fd = new FormData();
  appendFormData(fd, "name", String(payload.name ?? "").trim());
  appendFormData(fd, "code", String(payload.code ?? payload.broker_code ?? "").trim() || generateBrokerCode());
  appendFormData(fd, "phone", brokerPhoneToApi(payload.phone));
  appendFormData(fd, "national_id", String(payload.national_id ?? payload.identity_number ?? "").trim());
  appendFormData(fd, "commission_type", commissionTypeToApi(payload.commission_type));
  appendFormData(fd, "commission", Number(payload.commission) || 0);
  appendFormData(fd, "bank_name", String(payload.bank_name ?? "").trim());
  appendFormData(fd, "account_number", String(payload.account_number ?? "").trim());
  appendFormData(
    fd,
    "account_holder_name",
    String(payload.account_holder_name ?? payload.account_owner ?? "").trim(),
  );

  const image = payload.national_id_image ?? payload.photo;
  if (image instanceof File) {
    fd.append("national_id_image", image);
  }

  return fd;
}

async function parseBrokerResponse(res) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      (typeof json?.errors === "object"
        ? Object.values(json.errors).flat().join(" — ")
        : null) ||
      json?.message ||
      json?.error ||
      `خطأ ${res.status}`;
    throw new Error(msg);
  }
  return normalizeBroker(json?.broker ?? json?.data ?? json);
}

/** GET /api/brokers */
export async function fetchBrokers(signal) {
  const res = await fetch(`${API_BASE}/brokers`, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) throw new Error(`فشل تحميل الوسطاء (${res.status})`);
  const json = await res.json();
  return asList(json).map(normalizeBroker).filter(Boolean);
}

/** GET /api/brokers/:id */
export async function fetchBrokerById(id, signal) {
  if (id == null || id === "") throw new Error("معرّف الوسيط غير متوفر");
  const res = await fetch(`${API_BASE}/brokers/${id}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) throw new Error(`فشل تحميل تفاصيل الوسيط (${res.status})`);
  const json = await res.json();
  return normalizeBroker(json?.broker ?? json?.data ?? json);
}

async function authJsonHeaders(json = false) {
  const token = await getIdToken();
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

function normalizeBrokerTripRow(t) {
  const totalPrice = Number(t.total_price ?? t.price ?? 0) || 0;
  const amountPaid = Number(t.amount_paid ?? 0) || 0;
  const remaining = t.remaining_amount != null
    ? Number(t.remaining_amount) || 0
    : Math.max(0, totalPrice - amountPaid);
  return {
    id: t.id ?? t.trip_id,
    from: t.from ?? t.from_location ?? "",
    to: t.to ?? t.to_location ?? "",
    status: t.status ?? t.trip_status ?? "",
    total_price: totalPrice,
    amount_paid: amountPaid,
    remaining_amount: remaining,
    our_commission: Number(t.our_commission ?? 0) || 0,
    broker_commission: Number(
      t.broker_commission ?? t.commission_amount ?? 0,
    ) || 0,
    date: t.trip_date ?? t.start_date ?? t.date ?? null,
    trip_date: t.trip_date ?? t.start_date ?? t.date ?? null,
    created_at: t.created_at ?? t.createdAt ?? null,
  };
}

function mergeBrokerTripDates(row, meta) {
  if (!meta) return row;
  const tripDate = row.trip_date ?? meta.trip_date ?? null;
  const createdAt = row.created_at ?? meta.created_at ?? null;
  return {
    ...row,
    trip_date: tripDate,
    created_at: createdAt,
    date: createdAt,
  };
}

/** تواريخ الرحلة من can-withdraw (قائمة trips لا تُرجع created_at / trip_date) */
async function fetchBrokerTripDateMeta(brokerId, signal) {
  try {
    const res = await fetch(`${API_BASE}/brokers/can-withdraw`, {
      headers: await authJsonHeaders(),
      signal,
    });
    if (!res.ok) return new Map();
    const json = await res.json();
    const blocks = Array.isArray(json?.data) ? json.data : asList(json);
    const block = blocks.find((b) => String(b.broker?.id) === String(brokerId));
    const brokerCreated = block?.broker?.created_at ?? block?.broker?.createdAt ?? null;
    const trips = block?.trips ?? [];
    const map = new Map();
    for (const t of trips) {
      const tripId = t.id ?? t.trip_id;
      if (tripId == null) continue;
      map.set(String(tripId), {
        trip_date: t.trip_date ?? t.start_date ?? t.date ?? null,
        created_at: t.created_at ?? t.createdAt ?? brokerCreated ?? null,
      });
    }
    return map;
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    return new Map();
  }
}

async function fetchTripCreatedMeta(tripId, signal) {
  const res = await fetch(`${API_BASE}/trips-without-driver/${tripId}`, {
    headers: await authJsonHeaders(),
    signal,
  });
  if (!res.ok) return null;
  const json = await res.json();
  const trip = json?.data ?? json?.trip ?? json;
  if (!trip || typeof trip !== "object") return null;
  return {
    trip_date: trip.trip_date ?? trip.start_date ?? trip.date ?? null,
    created_at: trip.created_at ?? trip.createdAt ?? null,
  };
}

async function enrichBrokerTripsMissingDates(rows, signal) {
  const missing = rows.filter((r) => r.id != null && !r.created_at);
  if (!missing.length) return rows;

  const pairs = await Promise.all(
    missing.map(async (row) => {
      try {
        const meta = await fetchTripCreatedMeta(row.id, signal);
        return [String(row.id), meta];
      } catch (e) {
        if (e?.name === "AbortError") throw e;
        return [String(row.id), null];
      }
    }),
  );

  const metaById = new Map(pairs.filter(([, meta]) => meta));
  return rows.map((row) => mergeBrokerTripDates(row, metaById.get(String(row.id))));
}

/** GET /api/brokers/:id/trips — تفاصيل رحلات الوسيط */
export async function fetchBrokerTrips(id, signal) {
  if (id == null || id === "") throw new Error("معرّف الوسيط غير متوفر");
  const headers = await authJsonHeaders();
  const [res, dateMeta] = await Promise.all([
    fetch(`${API_BASE}/brokers/${id}/trips`, { headers, signal }),
    fetchBrokerTripDateMeta(id, signal),
  ]);
  if (!res.ok) throw new Error(`فشل تحميل رحلات الوسيط (${res.status})`);
  const json = await res.json();
  const list = Array.isArray(json?.data) ? json.data : asList(json);
  const rows = list.map((raw) => {
    const row = normalizeBrokerTripRow(raw);
    return mergeBrokerTripDates(row, dateMeta.get(String(row.id)));
  });
  return enrichBrokerTripsMissingDates(rows, signal);
}

/** POST /api/broker-withdraw-request */
export async function submitBrokerWithdrawRequest({ trip_id, broker_id }) {
  const res = await fetch(`${API_BASE}/broker-withdraw-request`, {
    method: "POST",
    headers: await authJsonHeaders(true),
    body: JSON.stringify({
      trip_id: Number(trip_id) || trip_id,
      broker_id: Number(broker_id) || broker_id,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error || `فشل طلب السحب (${res.status})`);
  }
  return json;
}

/** وسطاء بسحب معتمد — من trip-edit-requeststest (لا يوجد مسار approved-broker-withdrawals على السيرفر) */
export async function fetchApprovedBrokerWithdrawals(signal) {
  return fetchApprovedBrokerWithdrawalsFallback(signal);
}

function parseChangesObject(raw) {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return {};
}

function mapApprovedBrokerWithdrawRows(list) {
  return (Array.isArray(list) ? list : []).map((row) => {
    const broker = normalizeBroker(row.broker ?? {});
    const trip = normalizeBrokerTripRow(row.trip ?? {});
    const ch = parseChangesObject(row.changes);
    return {
      broker,
      brokerId: broker?.id ?? row.broker_id ?? ch.broker_id,
      trip,
      tripId: trip?.id ?? row.trip_id ?? ch.trip_id,
      amount: Number(ch.amount ?? row.amount ?? trip.broker_commission ?? trip.our_commission ?? 0) || 0,
    };
  }).filter((r) => r.brokerId && r.tripId);
}

async function fetchApprovedBrokerWithdrawalsFallback(signal) {
  try {
    const res = await fetch(`${API_BASE}/trip-edit-requeststest`, {
      headers: await authJsonHeaders(),
      signal,
    });
    if (!res.ok) return [];
    const json = await res.json();
    const list = asList(json);
    const approved = list.filter((row) => {
      if (String(row.request_type ?? "").toLowerCase() !== "broker_withdraw") return false;
      const st = String(row.status ?? row.request_status ?? "").toLowerCase();
      return st === "approved" || st === "موافق";
    });
    return mapApprovedBrokerWithdrawRows(
      approved.map((row) => {
        const ch = parseChangesObject(row.changes);
        return {
          broker_id: row.broker_id ?? ch.broker_id,
          trip_id: row.trip_id ?? ch.trip_id,
          broker: row.broker,
          trip: row.trip,
          changes: ch,
        };
      }),
    );
  } catch {
    return [];
  }
}

/** وسطاء معتمدون لرحلة معيّنة (لإسناد دفعة / عمولة وسيط) */
export function filterApprovedBrokerRecipients(rows, tripId) {
  const tid = String(tripId ?? "").trim();
  if (!tid) return [];
  return rows
    .filter((r) => String(r.tripId) === tid)
    .map((r) => ({
      id: r.brokerId,
      name: r.broker?.name ?? "",
      last_name: "",
      phone: r.broker?.phone ?? "",
      broker_code: r.broker?.broker_code ?? "",
      withdraw_amount: r.amount,
    }));
}

/** POST /api/brokers — FormData */
export async function createBroker(payload) {
  const res = await fetch(`${API_BASE}/brokers`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: buildBrokerFormData(payload),
  });
  return parseBrokerResponse(res);
}

/** POST /api/brokers/:id — FormData (فيه صورة) */
export async function updateBroker(id, payload) {
  if (id == null || id === "") throw new Error("معرّف الوسيط غير متوفر");
  const res = await fetch(`${API_BASE}/brokers/${id}`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: buildBrokerFormData(payload),
  });
  return parseBrokerResponse(res);
}

/** DELETE /api/brokers/:id */
export async function deleteBroker(id) {
  if (id == null || id === "") throw new Error("معرّف الوسيط غير متوفر");
  const res = await fetch(`${API_BASE}/brokers/${id}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error || `فشل حذف الوسيط (${res.status})`);
  }
  return true;
}
