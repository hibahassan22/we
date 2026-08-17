import { getIdToken, getSession } from "./authService.js";
import {
  fetchApiActorContext,
  appendApiActorToFormData,
  fetchTrackingActor,
  applyTrackingActorToFormData,
  applyTrackingActorToPayload,
  withApiActorPayload,
  withApiActorFormData,
} from "../lib/assignmentContext.js";
import {
  fetchAccountScopedTrips,
  resolveCurrentSaleIdForScope,
} from "./accountScopeService.js";
import { shouldUseTripOverviewApis } from "./roleService.js";
import {
  WITHOUT_DRIVER_CHANGE_STATUS_OPTIONS,
  withoutDriverStatusToArabic,
  resolveWithoutDriverEditStatus,
  isTerminatedTripStatusValue,
  isCancelledTripStatusValue,
} from "../lib/tripWithoutStatus.js";

const API_BASE = "/api";

export const TRIP_STATUS_OPTIONS = [
  { value: "معلقة", label: "معلقة" },
  { value: "نشط", label: "نشط" },
  { value: "تمت", label: "تمت" },
  { value: "ملغية", label: "ملغية" },
  { value: "متكنسلة", label: "متكنسلة" },
];

export const KNSL_STATUS_VALUES = new Set([
  "terminated",
  "متكنسلة",
  "كنسل",
  "knsl",
]);

export function isKnslStatusValue(value) {
  return KNSL_STATUS_VALUES.has(value) || isTerminatedTripStatusValue(value);
}

const WITHOUT_DRIVER_STATUS_MAP = {
  on_hold: "معلقة",
  pending: "نشط",
  completed: "تمت",
  cancelled: "ملغية",
  terminated: "متكنسلة",
  offered: "نشط",
  active: "نشط",
  suspended: "معلقة",
  knsl: "متكنسلة",
  cancel: "ملغية",
  progress: "نشط",
  in_progress: "نشط",
  تم: "تمت",
  "قيد التنفيذ": "نشط",
};

function normalizeTripResponse(raw) {
  return raw?.data ?? raw?.trip ?? raw ?? null;
}

async function fetchTripJsonIfOk(path, headers = { Accept: "application/json" }) {
  try {
    const res = await fetch(`${API_BASE}/${path}`, { headers });
    if (!res.ok) return null;
    const json = await res.json().catch(() => ({}));
    return normalizeTripResponse(json);
  } catch {
    return null;
  }
}

/** كاش لتقليل تكرار طلبات الرحلات الفاشلة/الناجحة في نفس الجلسة */
const silentTripCache = new Map();

/** جلب بيانات الرحلة دون رمي خطأ — بدون مسارات GET المعروفة بالفشل (TripWithout = PUT فقط) */
export async function fetchTripRecordSilent(tripId) {
  const key = String(tripId ?? "").trim();
  if (!key) return null;
  if (silentTripCache.has(key)) return silentTripCache.get(key);

  const enc = encodeURIComponent(key);
  const headers = { Accept: "application/json" };
  const trip =
    (await fetchTripJsonIfOk(`trips/${enc}`, headers))
    ?? (await fetchTripJsonIfOk(`trips-without-driver/${enc}`, headers));

  silentTripCache.set(key, trip);
  return trip;
}

export function pickDriverIdFromTrip(trip) {
  if (!trip) return null;
  const id = trip.driver_id ?? trip.driver?.id;
  if (id == null || id === "") return null;
  return String(id);
}

function parseTripListResponse(json) {
  if (Array.isArray(json)) return json;
  return json?.data ?? json?.trips ?? json?.value ?? [];
}

/** توحيد قائمة السيلز من أشكال الاستجابة المختلفة */
export function normalizeTripSales(trip) {
  if (!trip || typeof trip !== "object") return [];
  const raw =
    (Array.isArray(trip.sales) && trip.sales)
    || (Array.isArray(trip.sale) && trip.sale)
    || (Array.isArray(trip.sales_users) && trip.sales_users)
    || [];
  return raw
    .map((s) => {
      if (s == null) return null;
      if (typeof s === "string" || typeof s === "number") {
        return { id: String(s), name: "" };
      }
      const id = s.id ?? s.sale_id ?? s.sales_id ?? null;
      const name = String(s.name ?? s.full_name ?? s.sale_name ?? "").trim();
      if (!id && !name) return null;
      return { ...s, id: id != null ? String(id) : undefined, name };
    })
    .filter(Boolean);
}

/** أسماء السيلز للعرض في الكروت والتصدير */
export function resolveTripSalesNames(trip) {
  const names = normalizeTripSales(trip)
    .map((s) => s.name)
    .filter(Boolean);
  return names.length ? names.join("، ") : "—";
}

/** دمج sales / الراكب من trip-without-drivers على قوائم الـ overview اللي ناقصة */
export function enrichTripsWithSalesRelations(baseTrips = [], richTrips = []) {
  const byId = new Map();
  for (const trip of richTrips) {
    const id = String(trip?.id ?? "").trim();
    if (id) byId.set(id, trip);
  }
  return (baseTrips ?? []).map((trip) => {
    const rich = byId.get(String(trip?.id ?? "").trim());
    if (!rich) {
      const sales = normalizeTripSales(trip);
      return sales.length ? { ...trip, sales } : trip;
    }
    const baseSales = normalizeTripSales(trip);
    const richSales = normalizeTripSales(rich);
    const sales = baseSales.length ? baseSales : richSales;
    return {
      ...trip,
      sales,
      main_passenger: trip.main_passenger ?? rich.main_passenger ?? null,
      driver: trip.driver ?? rich.driver ?? null,
      customer_phone: trip.customer_phone || rich.customer_phone || resolveTripCustomerPhone(rich),
    };
  });
}

async function fetchTripWithoutDriversRichList() {
  const res = await fetch(`${API_BASE}/trip-without-drivers`, {
    headers: await paymentRequestHeaders(),
  });
  if (!res.ok) return [];
  return parseTripListResponse(await res.json()).map(normalizeWithoutDriverTrip);
}

export function normalizeWithoutDriverTrip(trip) {
  if (!trip) return trip;
  const mainPassenger =
    trip.main_passenger
    ?? trip.mainPassenger
    ?? trip["الراكب الاساسى"]
    ?? trip["الراكب الأساسي"]
    ?? null;
  const sales = normalizeTripSales(trip);
  return {
    ...trip,
    trip_status:
      trip.trip_status
      ?? WITHOUT_DRIVER_STATUS_MAP[trip.status]
      ?? withoutDriverStatusToArabic(trip.status)
      ?? trip.status,
    customer_phone: resolveTripCustomerPhone({ ...trip, main_passenger: mainPassenger }),
    region: trip.region ?? trip.city,
    main_passenger: mainPassenger,
    sales,
    _supportsAddPayment: true,
  };
}

/** استخراج قائمة الركاب من بيانات الرحلة */
export function extractTripPassengers(trip) {
  if (!trip) return [];

  const list = [];
  const seen = new Set();

  const add = (p, isMain = false) => {
    if (!p || typeof p !== "object") return;

    let customerId = p.customer_id ?? p.customer?.id ?? null;
    let passengerId = p.passenger_id ?? p.trip_passenger_id ?? null;
    const rawId = p.id ?? null;

    if (rawId != null) {
      if (customerId != null && String(rawId) !== String(customerId)) {
        passengerId = passengerId ?? rawId;
      } else if (customerId == null) {
        // id بدون customer_id = معرّف صف الراكب في الرحلة وليس العميل
        passengerId = passengerId ?? rawId;
      }
    }

    const name = p.full_name ?? p.name ?? p.customer_name;
    const phone = p.phone ?? p.customer_phone ?? p.customer?.phone;

    if (!name && !phone && passengerId == null && customerId == null) return;

    const key = customerId != null
      ? `customer:${customerId}`
      : passengerId != null
        ? `passenger:${passengerId}`
        : `name:${name}:${phone}`;
    if (seen.has(key)) return;
    seen.add(key);

    list.push({
      passengerId,
      customerId,
      name: name ?? "—",
      phone: phone ?? "—",
      nationality: p.nationality,
      gender: p.gender,
      isMain: isMain || Boolean(p.is_main ?? p.isMain),
    });
  };

  const mainPassenger =
    trip.main_passenger
    ?? trip.mainPassenger
    ?? trip["الراكب الاساسى"] ??
    trip["الراكب الأساسي"];

  if (mainPassenger) add(mainPassenger, true);

  const arrays = [
    trip.passengers,
    trip.trip_passengers,
    trip.customers,
    trip.passenger_list,
  ];
  arrays.forEach((arr) => {
    if (Array.isArray(arr)) arr.forEach((p) => add(p));
  });

  if (!list.length && (trip.customer_name || trip.customer_phone || trip.customer_id)) {
    add({
      customer_id: trip.customer_id,
      full_name: trip.customer_name,
      phone: trip.customer_phone,
    }, true);
  }

  return list;
}

function pickPhone(obj) {
  if (!obj || typeof obj !== "object") return null;
  const v =
    obj.phone
    ?? obj.mobile
    ?? obj.customer_phone
    ?? obj.phone_number
    ?? obj.customer?.phone
    ?? obj.customer?.mobile;
  if (v == null || String(v).trim() === "") return null;
  return String(v).trim();
}

/** هاتف العميل / الراكب الأساسي — للقوائم والتفاصيل */
export function resolveTripCustomerPhone(trip) {
  if (!trip) return "—";

  const direct = pickPhone({ phone: trip.customer_phone })
    ?? pickPhone({ phone: trip.client_phone })
    ?? pickPhone({ phone: trip.phone })
    ?? pickPhone(trip.customer);
  if (direct) return direct;

  const main =
    trip.main_passenger
    ?? trip.mainPassenger
    ?? trip["الراكب الاساسى"]
    ?? trip["الراكب الأساسي"]
    ?? trip["الراكب الاساسي"];
  const fromMain = pickPhone(main);
  if (fromMain) return fromMain;

  const passengers = extractTripPassengers(trip);
  const mainRow = passengers.find((p) => p.isMain) ?? passengers[0];
  if (mainRow?.phone && mainRow.phone !== "—") return mainRow.phone;

  return "—";
}

/** اسم ورقم العميل / الراكب الأساسي للرحلة */
export function resolveTripCustomerContact(trip) {
  if (!trip) return { name: "", phone: "", customerId: null };

  const passengers = extractTripPassengers(trip);
  const main = passengers.find((p) => p.isMain) || passengers[0];

  const customerId =
    main?.customerId
    ?? trip.customer_id
    ?? trip.customer?.id
    ?? null;

  let name = main?.name && main.name !== "—" ? String(main.name).trim() : "";
  if (!name) {
    name = String(
      trip.customer_name
      ?? trip.client_name
      ?? trip.customer?.full_name
      ?? trip.customer?.name
      ?? "",
    ).trim();
  }

  let phone = resolveTripCustomerPhone(trip);
  if (phone === "—") phone = "";
  if (!phone && main?.phone && main.phone !== "—") {
    phone = String(main.phone).trim();
  }

  return {
    name,
    phone,
    customerId: customerId != null && customerId !== "" ? String(customerId) : null,
  };
}

/** عمولة الشركة على الرحلة (ما اتفق عليه للرحلة) */
export function resolveTripCommissionAmount(trip) {
  if (!trip) return null;
  const raw =
    trip.our_commission
    ?? trip.commission
    ?? trip.commission_amount
    ?? trip.new_commission;
  if (raw == null || raw === "") return null;
  const n = Number(String(raw).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

/** دمج رحلة معروضة + مسندة لاستكمال العميل والركاب */
export function mergeTripRecordsForReport(withoutTrip, assignedTrip) {
  const a = withoutTrip ?? null;
  const b = assignedTrip ?? null;
  if (!a) return b;
  if (!b) return a;

  const pickArray = (x, y) => (Array.isArray(x) && x.length ? x : y);

  return {
    ...b,
    ...a,
    customer: a.customer ?? b.customer,
    customer_id: a.customer_id ?? b.customer_id,
    customer_name: a.customer_name ?? b.customer_name,
    customer_phone: a.customer_phone ?? b.customer_phone,
    client_name: a.client_name ?? b.client_name,
    client_phone: a.client_phone ?? b.client_phone,
    our_commission: a.our_commission ?? b.our_commission,
    commission: a.commission ?? b.commission,
    commission_amount: a.commission_amount ?? b.commission_amount,
    main_passenger: a.main_passenger ?? b.main_passenger,
    mainPassenger: a.mainPassenger ?? b.mainPassenger,
    "الراكب الاساسى": a["الراكب الاساسى"] ?? b["الراكب الاساسى"],
    "الراكب الأساسي": a["الراكب الأساسي"] ?? b["الراكب الأساسي"],
    trip_passengers: pickArray(a.trip_passengers, b.trip_passengers),
    passengers: pickArray(a.passengers, b.passengers),
    customers: pickArray(a.customers, b.customers),
    payment_history: pickArray(a.payment_history, b.payment_history)
      ?? pickArray(b.payment_history, a.payment_history),
    payments: pickArray(a.payments, b.payments),
    trip_payments: pickArray(a.trip_payments, b.trip_payments),
  };
}

export function normalizeRegularTrip(trip) {
  if (!trip) return trip;
  return { ...trip, _supportsAddPayment: false };
}

function mergeTripLists(primary = [], secondary = []) {
  const map = new Map();
  for (const trip of [...primary, ...secondary]) {
    const id = trip?.id ?? trip?.trip_id;
    if (id == null) continue;
    const key = String(id);
    if (!map.has(key)) map.set(key, trip);
  }
  return [...map.values()];
}

/** رحلة مُسنَدة لسائق — من بيانات الرحلة المحلية */
export function hasAssignedDriver(trip) {
  if (!trip) return false;
  if (trip.driver_id != null && trip.driver_id !== "") return true;
  if (trip.driver?.id || trip.driver?.name) return true;
  return false;
}

function parseHasDriverJson(json) {
  const raw = json?.has_driver ?? json?.data?.has_driver ?? json?.hasDriver ?? json?.data?.hasDriver;
  if (raw === true || raw === 1) return true;
  const s = String(raw ?? "").trim().toLowerCase();
  return s === "true" || s === "1" || s === "yes";
}

/** GET /api/trip/{id}/has-driver — هل الرحلة مُسنَدة لسائق؟ */
export async function fetchTripHasDriver(tripId, signal) {
  if (tripId == null || tripId === "") return false;
  const url = `${API_BASE}/trip/${tripId}/has-driver`;
  const attempts = [await paymentRequestHeaders(), { Accept: "application/json" }];
  for (const headers of attempts) {
    try {
      const res = await fetch(url, { headers, signal });
      if (!res.ok) continue;
      const json = await res.json().catch(() => ({}));
      return parseHasDriverJson(json);
    } catch (err) {
      if (err?.name === "AbortError") throw err;
    }
  }
  return false;
}

function delayMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** إعادة محاولة has-driver بعد الموافقة — السيرفر قد يتأخر قليلاً */
export async function fetchTripsHasDriverMapWithRetry(tripIds, signal, { attempts = 5, delay = 400 } = {}) {
  const unique = [...new Set(tripIds.map((id) => String(id)).filter(Boolean))];
  if (!unique.length) return {};
  let map = {};
  for (let i = 0; i < attempts; i += 1) {
    map = await fetchTripsHasDriverMap(unique, signal);
    const stillOpen = unique.filter((id) => map[id] !== true);
    if (!stillOpen.length || i === attempts - 1) break;
    await delayMs(delay);
  }
  return map;
}

export const TRIP_DRIVER_ASSIGNED_EVENT = "trip-driver-assigned";

export function dispatchTripDriverAssigned({ tripId, driverId, driver } = {}) {
  if (tripId == null || tripId === "") return;
  const detail = { tripId, driverId, driver };
  window.dispatchEvent(new CustomEvent(TRIP_DRIVER_ASSIGNED_EVENT, { detail }));
  window.dispatchEvent(
    new CustomEvent("trips-list-refresh", { detail: { afterAssign: true, ...detail } }),
  );
  window.dispatchEvent(new CustomEvent("trips-list-show-assigned", { detail }));
}

/** نقل رحلة من المعروضة إلى المسندة محلياً بعد الموافقة على الإسناد */
export function promoteOfferedTripToAssigned(prevOffered, prevAssigned, tripId, driverId, driver) {
  const id = String(tripId);
  const match = (prevOffered ?? []).find((t) => String(t.id) === id);
  if (!match) {
    return { offered: prevOffered ?? [], assigned: prevAssigned ?? [], mapPatch: { [id]: true } };
  }
  const promoted = normalizeWithoutDriverTrip({
    ...match,
    driver_id: driverId ?? match.driver_id,
    driver: driver ?? match.driver ?? (driverId ? { id: driverId } : null),
  });
  return {
    offered: (prevOffered ?? []).filter((t) => String(t.id) !== id),
    assigned: mergeTripListsById(prevAssigned ?? [], [promoted]),
    mapPatch: { [id]: true },
  };
}

/** جلب حالة السائق لعدة رحلات بالتوازي */
export async function fetchTripsHasDriverMap(tripIds, signal) {
  const unique = [...new Set(tripIds.map((id) => String(id)).filter(Boolean))];
  if (!unique.length) return {};

  const entries = await Promise.all(
    unique.map(async (id) => {
      try {
        const has = await fetchTripHasDriver(id, signal);
        return [id, has];
      } catch (err) {
        if (err?.name === "AbortError") throw err;
        return [id, false];
      }
    }),
  );
  return Object.fromEntries(entries);
}

function sortTripsByRecent(trips) {
  return [...trips].sort((a, b) => {
    const da = new Date(a?.updated_at ?? a?.created_at ?? 0).getTime();
    const db = new Date(b?.updated_at ?? b?.created_at ?? 0).getTime();
    return db - da;
  });
}

/** فصل المعروضة (بدون سائق) عن التي أصبحت مسندة حسب has-driver */
export function partitionOfferedTripsByDriverStatus(offeredList = [], driverMap = {}) {
  const openOffered = [];
  const assignedFromOffered = [];
  for (const trip of offeredList) {
    const id = String(trip?.id ?? "");
    const hasDriver = driverMap[id] === true || hasAssignedDriver(trip);
    if (hasDriver) assignedFromOffered.push(trip);
    else openOffered.push(trip);
  }
  return { openOffered, assignedFromOffered };
}

export function mergeTripListsById(primary = [], extra = []) {
  const map = new Map();
  for (const trip of [...primary, ...extra]) {
    if (trip?.id == null || trip?.id === "") continue;
    const id = String(trip.id);
    const prev = map.get(id);
    map.set(id, prev ? { ...prev, ...trip } : trip);
  }
  return sortTripsByRecent([...map.values()]);
}

function buildDriverMapFromTrips(withDriverTrips = [], withoutDriverTrips = []) {
  const driverMap = {};
  for (const trip of withDriverTrips) {
    const key = String(trip?.id ?? "");
    if (key) driverMap[key] = true;
  }
  for (const trip of withoutDriverTrips) {
    const key = String(trip?.id ?? "");
    if (key && driverMap[key] === undefined) driverMap[key] = false;
  }
  return driverMap;
}

/** أدمن / مدير العملاء / مدير خدمة العملاء / مدير: with-driver + without-driver + total */
async function fetchTripListFromOverviewApis({ retryHasDriver = false } = {}) {
  const [totalOv, withDriverOv, withoutDriverOv, richOffered] = await Promise.all([
    fetchTripsTotalOverview().catch(() => ({ trips_count: 0 })),
    fetchTripsWithDriverOverview().catch(() => ({ trips_count: 0, trips: [] })),
    fetchTripsWithoutDriverOverview().catch(() => ({ trips_count: 0, trips: [] })),
    fetchTripWithoutDriversRichList().catch(() => []),
  ]);

  const assignedTrips = sortTripsByRecent(
    (withDriverOv.trips ?? []).map(normalizeWithoutDriverTrip),
  );
  const offeredTrips = sortTripsByRecent(
    enrichTripsWithSalesRelations(
      (withoutDriverOv.trips ?? []).map(normalizeWithoutDriverTrip),
      richOffered,
    ),
  );

  let driverMap = buildDriverMapFromTrips(assignedTrips, offeredTrips);

  // تأكيد has-driver لو حابين دقة أعلى (اختياري)
  if (retryHasDriver && offeredTrips.length) {
    try {
      const extra = await fetchTripsHasDriverMapWithRetry(
        offeredTrips.map((t) => t.id),
        undefined,
        { attempts: 3, delay: 350 },
      );
      driverMap = { ...driverMap, ...extra };
    } catch {
      /* keep map */
    }
  }

  return {
    assignedTrips,
    offeredTrips,
    driverStatusMap: driverMap,
    overviewCounts: {
      total: Number(totalOv.trips_count ?? assignedTrips.length + offeredTrips.length),
      withDriver: Number(withDriverOv.trips_count ?? assignedTrips.length),
      withoutDriver: Number(withoutDriverOv.trips_count ?? offeredTrips.length),
    },
  };
}

/** باقي الأدوار: POST /api/account/trips حسب sale_id */
async function fetchTripListFromSaleScope({ retryHasDriver = false } = {}) {
  const saleId = await resolveCurrentSaleIdForScope().catch(() => "");
  if (!saleId) {
    const [assignedBase, offeredRaw] = await Promise.all([
      (async () => {
        const res = await fetch(`${API_BASE}/trips-without-bydriver`, {
          headers: await paymentRequestHeaders(),
        });
        if (!res.ok) return [];
        return parseTripListResponse(await res.json()).map(normalizeWithoutDriverTrip);
      })(),
      (async () => {
        const res = await fetch(`${API_BASE}/trip-without-drivers`, {
          headers: await paymentRequestHeaders(),
        });
        if (!res.ok) return [];
        return parseTripListResponse(await res.json()).map(normalizeWithoutDriverTrip);
      })(),
    ]);
    const offered = Array.isArray(offeredRaw) ? offeredRaw : [];
    let driverMap = {};
    if (offered.length) {
      try {
        driverMap = await fetchTripsHasDriverMapWithRetry(
          offered.map((t) => t.id),
          undefined,
          { attempts: retryHasDriver ? 6 : 3, delay: 350 },
        );
      } catch {
        driverMap = {};
      }
    }
    const { openOffered, assignedFromOffered } = partitionOfferedTripsByDriverStatus(offered, driverMap);
    return {
      assignedTrips: mergeTripListsById(
        (assignedBase ?? []).map(normalizeWithoutDriverTrip),
        assignedFromOffered.map(normalizeWithoutDriverTrip),
      ),
      offeredTrips: openOffered.map(normalizeWithoutDriverTrip),
      driverStatusMap: driverMap,
      overviewCounts: null,
    };
  }

  const [accountTrips, richOffered] = await Promise.all([
    fetchAccountScopedTrips(saleId),
    fetchTripWithoutDriversRichList().catch(() => []),
  ]);
  const normalized = sortTripsByRecent(
    enrichTripsWithSalesRelations(
      (Array.isArray(accountTrips) ? accountTrips : []).map(normalizeWithoutDriverTrip),
      richOffered,
    ),
  );
  let driverMap = {};
  if (normalized.length) {
    try {
      const ids = normalized.map((t) => t.id);
      driverMap = await fetchTripsHasDriverMapWithRetry(ids, undefined, {
        attempts: retryHasDriver ? 6 : 3,
        delay: 350,
      });
    } catch {
      driverMap = {};
    }
  }
  for (const trip of normalized) {
    const key = String(trip?.id ?? "");
    if (!key) continue;
    if (trip?.driver_id != null && String(trip.driver_id).trim() !== "") {
      driverMap[key] = true;
    }
  }
  const { openOffered, assignedFromOffered } = partitionOfferedTripsByDriverStatus(
    normalized,
    driverMap,
  );
  return {
    assignedTrips: mergeTripListsById(assignedFromOffered, []),
    offeredTrips: openOffered,
    driverStatusMap: driverMap,
    overviewCounts: null,
  };
}

/**
 * أدمن أو مدير العملاء أو مدير خدمة العملاء أو مدير → /trips/total + with-driver + without-driver
 * غير كده → /account/trips بـ sale_id
 */
export async function fetchTripListPageData({ retryHasDriver = false } = {}) {
  if (await shouldUseTripOverviewApis()) {
    return fetchTripListFromOverviewApis({ retryHasDriver });
  }
  return fetchTripListFromSaleScope({ retryHasDriver });
}

/** سجل الرحلات (مع سائق) */
export async function fetchAllTripsForList() {
  if (await shouldUseTripOverviewApis()) {
    const { trips } = await fetchTripsWithDriverOverview();
    return sortTripsByRecent((trips ?? []).map(normalizeWithoutDriverTrip));
  }

  const saleId = await resolveCurrentSaleIdForScope().catch(() => "");
  if (saleId) {
    const accountTrips = await fetchAccountScopedTrips(saleId);
    const normalized = sortTripsByRecent(
      (Array.isArray(accountTrips) ? accountTrips : []).map(normalizeWithoutDriverTrip),
    );
    return normalized.filter((t) => t?.driver_id != null && String(t.driver_id).trim() !== "");
  }

  const res = await fetch(`${API_BASE}/trips-without-bydriver`, {
    headers: await paymentRequestHeaders(),
  });
  if (!res.ok) throw new Error("فشل تحميل الرحلات");
  const list = parseTripListResponse(await res.json());
  return sortTripsByRecent(list.map(normalizeWithoutDriverTrip));
}

/** الرحلات المعروضة (بدون سائق) */
export async function fetchOfferedTripsList() {
  if (await shouldUseTripOverviewApis()) {
    const [{ trips }, richOffered] = await Promise.all([
      fetchTripsWithoutDriverOverview(),
      fetchTripWithoutDriversRichList().catch(() => []),
    ]);
    return sortTripsByRecent(
      enrichTripsWithSalesRelations(
        (trips ?? []).map(normalizeWithoutDriverTrip),
        richOffered,
      ),
    );
  }

  const saleId = await resolveCurrentSaleIdForScope().catch(() => "");
  if (saleId) {
    const [accountTrips, richOffered] = await Promise.all([
      fetchAccountScopedTrips(saleId),
      fetchTripWithoutDriversRichList().catch(() => []),
    ]);
    const normalized = sortTripsByRecent(
      enrichTripsWithSalesRelations(
        (Array.isArray(accountTrips) ? accountTrips : []).map(normalizeWithoutDriverTrip),
        richOffered,
      ),
    );
    return normalized.filter((t) => t?.driver_id == null || String(t.driver_id).trim() === "");
  }

  const res = await fetch(`${API_BASE}/trip-without-drivers`, {
    headers: await paymentRequestHeaders(),
  });
  if (!res.ok) throw new Error("فشل تحميل الرحلات المعروضة");
  return sortTripsByRecent(parseTripListResponse(await res.json()).map(normalizeWithoutDriverTrip));
}

/** GET /api/trips/total — إجمالي جميع الرحلات */
export async function fetchTripsTotalOverview() {
  const res = await fetch(`${API_BASE}/trips/total`, {
    headers: await paymentRequestHeaders(),
  });
  if (!res.ok) throw new Error(`فشل تحميل إجمالي الرحلات (${res.status})`);
  const json = await res.json();
  return {
    message: json?.message ?? "",
    trips_count: Number(json?.trips_count ?? 0),
  };
}

/** GET /api/trips/with-driver */
export async function fetchTripsWithDriverOverview() {
  const res = await fetch(`${API_BASE}/trips/with-driver`, {
    headers: await paymentRequestHeaders(),
  });
  if (!res.ok) throw new Error(`فشل تحميل رحلات السائق (${res.status})`);
  const json = await res.json();
  const trips = sortTripsByRecent(parseTripListResponse(json).map(normalizeWithoutDriverTrip));
  return {
    message: json?.message ?? "",
    trips_count: Number(json?.trips_count ?? trips.length),
    trips,
  };
}

/** GET /api/trips/without-driver */
export async function fetchTripsWithoutDriverOverview() {
  const res = await fetch(`${API_BASE}/trips/without-driver`, {
    headers: await paymentRequestHeaders(),
  });
  if (!res.ok) throw new Error(`فشل تحميل الرحلات بدون سائق (${res.status})`);
  const json = await res.json();
  const trips = sortTripsByRecent(parseTripListResponse(json).map(normalizeWithoutDriverTrip));
  return {
    message: json?.message ?? "",
    trips_count: Number(json?.trips_count ?? trips.length),
    trips,
  };
}

export function formatPaymentError(raw, status) {
  const msg = String(raw ?? "").trim();
  if (msg.includes("No query results") || msg.includes("TripWithoutDriver")) {
    return "هذه الرحلة لا تدعم إضافة دفعة من هنا. اختر رحلة من الرحلات المعروضة.";
  }
  if (msg.includes("Malformed UTF-8")) {
    return "خطأ في ترميز البيانات. حاول مرة أخرى.";
  }
  return msg || `فشل إضافة الدفعة (${status})`;
}

async function paymentRequestHeaders() {
  const session = getSession();
  const token = session?.token ?? session?.sale?.token ?? await getIdToken();
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function buildTripPaymentFormData(payment, options = {}) {
  const assignDriver = options.assignDriver === true;
  const RECEIVER_TYPE_MAP = {
    حسابنا: "company",
    رصيد: "wallet",
    غير: "other",
  };
  const TRANSFER_METHOD_MAP = {
    "تحويل بنكي": "bank_transfer",
    كاش: "cash",
    "بوابة دفع": "payment_gateway",
  };
  const PAYMENT_TYPE_MAP = {
    بعمولة: "broker_commission",
    استرداد: "refund",
  };

  const fd = new FormData();
  const append = (key, val) => {
    if (val != null && val !== "") fd.append(key, String(val));
  };

  const recipientType = payment.recipient_type ?? "";
  const transferMethodAr = payment.transfer_method ?? "";
  const receiverType = payment.receiver_type ?? RECEIVER_TYPE_MAP[recipientType] ?? recipientType;
  const transferMethod = TRANSFER_METHOD_MAP[transferMethodAr] ?? transferMethodAr;
  const paymentDate = payment.payment_date ?? payment.commission_transfer_date;
  const senderName = payment.sender_name ?? payment.custom_sender_name;

  append("paid_amount", payment.paid_amount ?? payment.amount_paid);
  append("receiver_type", receiverType);
  append("next_payment_date", payment.next_payment_date);
  append("next_payment_amount", payment.next_payment_amount);
  fd.append("is_settlement", payment.is_settlement ? "1" : "0");
  append("notes", payment.notes ?? payment.payment_note);

  const finalize = () => {
    const newCommission =
      payment.new_commission ?? payment.our_commission ?? "";
    if (assignDriver) {
      append("our_commission", newCommission);
      append("total_price", payment.total_price);
    } else {
      fd.append("new_commission", String(newCommission));
      fd.append("our_commission", String(newCommission));
      append("total_price", payment.total_price);
    }
    const trackingSaleId = payment.sale_id ?? payment.sales_id;
    if (trackingSaleId != null && trackingSaleId !== "") {
      const sid = String(trackingSaleId);
      append("sales_id", sid);
      append("sale_id", sid);
    }
    if (payment.account_id != null && payment.account_id !== "") {
      append("account_id", payment.account_id);
    }
    return fd;
  };

  if (receiverType === "company") {
    append("payment_date", paymentDate);
    append("sender_name", senderName);
    append("transfer_method", transferMethod);
    if (transferMethod === "bank_transfer") {
      append("from_account", payment.from_account ?? payment.account_number);
      append("to_account", payment.to_account ?? payment.recipient_account);
      append("bank_id", payment.bank_id);
      append(
        "receiver_account_number",
        payment.receiver_account_number ?? payment.recipient_account ?? payment.to_account,
      );
    } else if (transferMethod === "cash") {
      append(
        "receiver_name",
        payment.receiver_name ?? payment.cash_recipient_name ?? payment.recipient_name,
      );
    }
    if (payment.transfer_image) fd.append("transfer_image", payment.transfer_image);
    return finalize();
  }

  if (receiverType === "wallet") {
    if (!assignDriver) {
      append("sender_name", senderName);
      append("from_account", payment.from_account ?? payment.account_number);
      append("account_number", payment.account_number ?? payment.from_account);
      append(
        "driver_id",
        payment.driver_id ?? payment.sender_driver_id ?? payment.assigned_driver_id,
      );
    }
    // يُرسل دائماً (إضافة دفعة أو إسناد) ليُحفظ في changes ويُخصم عند الموافقة
    const walletBalance =
      payment.wallet_balance ?? payment.driver_balance;
    if (walletBalance != null && walletBalance !== "") {
      append("wallet_balance", walletBalance);
    }
    const bankingStatus =
      payment.banking_status ?? payment.driver_banking_status;
    if (bankingStatus != null && bankingStatus !== "") {
      append("banking_status", bankingStatus);
      append("driver_banking_status", bankingStatus);
    }
    return finalize();
  }

  if (receiverType === "other") {
    const paymentType =
      payment.payment_type ??
      PAYMENT_TYPE_MAP[payment.recipient_mode] ??
      payment.recipient_mode;
    append("sender_name", senderName);
    append("payment_type", paymentType);
    append(
      "trip_edit_request_id",
      payment.trip_edit_request_id ?? payment.recipient_driver_id,
    );
    append("receiver_name", payment.receiver_name ?? payment.recipient_name);
    if (payment.transfer_image) fd.append("transfer_image", payment.transfer_image);
    return finalize();
  }

  return finalize();
}

function mapRecipientToReceiverType(recipientType) {
  const RECEIVER_TYPE_MAP = {
    حسابنا: "company",
    رصيد: "wallet",
    غير: "other",
  };
  return RECEIVER_TYPE_MAP[recipientType] ?? recipientType;
}

/** POST /trips/{id}/assign-driver-v2 — إسناد سائق + دفعة (كل طرق المستلم) */
export function buildAssignDriverV2FormData(assign) {
  const senderName =
    assign.sender_name ??
    assign.custom_sender_name ??
    (assign.sender_name === "" ? "" : undefined);

  const receiverType = mapRecipientToReceiverType(assign.recipient_type ?? "");

  const paymentPayload = {
    recipient_type: assign.recipient_type,
    transfer_method: assign.transfer_method,
    paid_amount: assign.paid_amount ?? assign.amount_paid,
    amount_paid: assign.paid_amount ?? assign.amount_paid,
    sales_id: assign.sales_id ?? assign.sale_id,
    sale_id: assign.sale_id ?? assign.sales_id,
    account_id: assign.account_id,
    commission_transfer_date: assign.commission_transfer_date ?? assign.payment_date,
    payment_date: assign.payment_date ?? assign.commission_transfer_date,
    sender_name: receiverType === "wallet" ? undefined : senderName,
    custom_sender_name: assign.custom_sender_name,
    account_number: assign.account_number,
    from_account: assign.from_account ?? assign.account_number,
    to_account: assign.to_account ?? assign.recipient_account,
    recipient_account: assign.recipient_account,
    bank_id: assign.bank_id,
    cash_recipient_name: assign.cash_recipient_name,
    recipient_name: assign.recipient_name,
    receiver_name: assign.receiver_name ?? assign.recipient_name,
    recipient_mode: assign.recipient_mode,
    payment_type: assign.payment_type,
    trip_edit_request_id: assign.trip_edit_request_id ?? assign.recipient_driver_id,
    transfer_image: assign.transfer_image,
    next_payment_date: assign.next_payment_date,
    next_payment_amount: assign.next_payment_amount,
    is_settlement: Boolean(assign.is_settlement),
    notes: assign.notes ?? assign.payment_note,
    our_commission: assign.our_commission,
    total_price: assign.total_price,
    // رصيد المحفظة بعد الخصم — يُحفظ في changes ويُطبَّق عند الموافقة
    wallet_balance: assign.wallet_balance ?? assign.driver_balance,
    driver_balance: assign.driver_balance ?? assign.wallet_balance,
    banking_status: assign.banking_status ?? assign.driver_banking_status,
    driver_banking_status: assign.driver_banking_status ?? assign.banking_status,
  };

  const fd = buildTripPaymentFormData(paymentPayload, { assignDriver: true });
  const append = (key, val) => {
    if (val != null && val !== "") fd.append(key, String(val));
  };

  append("driver_id", assign.driver_id);
  if (assign.sales_id != null && assign.sales_id !== "") {
    const sid = String(assign.sales_id);
    append("sales_id", sid);
    append("sale_id", sid);
  }
  // تتبع من نفّذ الإسناد (اختياري ما عدا sale_id الذي يُفرض في assignDriverV2)
  if (assign.account_id != null && assign.account_id !== "") {
    append("account_id", String(assign.account_id));
  }

  // موظف إضافي (يُرسل فقط مع account_to من الواجهة)
  if (
    assign.assigned_to != null
    && assign.assigned_to !== ""
    && assign.account_to != null
    && assign.account_to !== ""
  ) {
    append("assigned_to", assign.assigned_to);
    append("account_to", assign.account_to);
  }

  if (receiverType === "other") {
    append("from_account", assign.from_account ?? assign.account_number);
    append("to_account", assign.to_account ?? assign.recipient_account);
  }

  return fd;
}

/** استجابة إسناد تحتاج موافقة (طلب driver_assignment) */
export function isAssignPendingApprovalResponse(json, { driverIsDebtor = false } = {}) {
  if (!json || typeof json !== "object") return driverIsDebtor;
  if (json.trip_edit_request_id != null || json.request_id != null) return true;
  if (json.trip_edit_request || json.data?.trip_edit_request) return true;
  const reqType = String(json.request_type ?? json.data?.request_type ?? "").toLowerCase();
  if (reqType === "driver_assignment") return true;
  const status = String(json.status ?? json.data?.status ?? "").toLowerCase();
  if (status === "pending" || status === "معلق") return true;
  const msg = String(json.message ?? "").toLowerCase();
  if (
    msg.includes("approval")
    || msg.includes("موافقة")
    || msg.includes("طلب")
    || msg.includes("pending")
  ) {
    return true;
  }
  return driverIsDebtor;
}

export async function assignDriverV2(tripId, assign) {
  const tracking = await fetchTrackingActor({
    sales_id: assign.sales_id ?? assign.sale_id,
    account_id: assign.account_id,
  });
  if (!tracking.sales_id) {
    throw new Error("لا يمكن تحديد الموظف — سجّل الدخول مرة أخرى");
  }

  const fd = buildAssignDriverV2FormData({
    ...assign,
    sales_id: tracking.sales_id,
    sale_id: tracking.sale_id,
    account_id: tracking.account_id,
    assigned_to: assign.assigned_to,
    account_to: assign.account_to,
  });
  applyTrackingActorToFormData(fd, tracking);
  const headers = await paymentRequestHeaders();
  const id = encodeURIComponent(String(tripId).trim());

  const res = await fetch(`${API_BASE}/trips/${id}/assign-driver-v2`, {
    method: "POST",
    headers,
    body: fd,
    credentials: "same-origin",
  });

  const rawText = await res.text();
  let json = {};
  try {
    json = rawText ? JSON.parse(rawText) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const msg = formatPaymentApiError(json, res.status);
    const serverHint = json?.message || json?.error || "";
    const plain = rawText.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    throw new Error(
      msg || serverHint || plain.slice(0, 400) || `فشل إسناد الرحلة (${res.status})`,
    );
  }
  return json;
}

function formatPaymentApiError(json, status) {
  const detail = json?.message ?? json?.error;
  const errors = json?.errors;
  let extra = "";
  if (errors && typeof errors === "object") {
    extra = Object.values(errors).flat().filter(Boolean).join(" — ");
  }
  return formatPaymentError(extra || detail, status);
}

export async function addTripPayment(tripId, payment) {
  const tracking = await fetchTrackingActor({
    sales_id: payment?.sales_id ?? payment?.sale_id,
    account_id: payment?.account_id,
  });
  if (!tracking.sales_id) {
    throw new Error("لا يمكن تحديد الموظف — سجّل الدخول مرة أخرى");
  }

  const fd = buildTripPaymentFormData({
    ...payment,
    sales_id: tracking.sales_id,
    sale_id: tracking.sale_id,
    account_id: tracking.account_id,
  });
  applyTrackingActorToFormData(fd, tracking);
  const headers = await paymentRequestHeaders();
  const id = encodeURIComponent(String(tripId).trim());
  const path = `trips/${id}/add-paymenttest`;

  const res = await fetch(`${API_BASE}/${path}`, {
    method: "POST",
    headers,
    body: fd,
    redirect: "manual",
    credentials: "same-origin",
  });

  const rawText = await res.text();
  let json = {};
  try {
    json = rawText ? JSON.parse(rawText) : {};
  } catch {
    json = {};
  }

  if (res.type === "opaqueredirect" || res.status === 301 || res.status === 302 || res.status === 303) {
    throw new Error("انتهت الجلسة أو تم تحويل الطلب — سجّلي الدخول ثم أعيدي المحاولة");
  }

  if (res.status === 405) {
    throw new Error("طريقة الطلب غير صحيحة — يجب إرسال الدفعة بـ POST من زر الحفظ وليس فتح الرابط في المتصفح");
  }

  if (!res.ok) {
    const fromHtml = rawText.includes("Method Not Allowed")
      ? "السيرفر استقبل GET بدل POST — تأكدي من الضغط على «حفظ» داخل النموذج"
      : "";
    const msg = formatPaymentApiError(json, res.status);
    throw new Error(fromHtml || msg || rawText.slice(0, 280) || `فشل إضافة الدفعة (${res.status})`);
  }
  return json;
}

export async function fetchTripById(id) {
  const trip = await fetchTripRecordSilent(id);
  if (!trip) throw new Error(`فشل تحميل الرحلة (404)`);
  return trip;
}

/** جلب رحلة بدون سائق (تفاصيل الرحلة قبل إضافة دفعة عبر add-paymenttest) */
export async function fetchTripWithoutDriverById(id) {
  const enc = encodeURIComponent(String(id ?? "").trim());
  const trip = await fetchTripJsonIfOk(`trips-without-driver/${enc}`);
  if (!trip) throw new Error(`فشل تحميل الرحلة (${404})`);
  return trip;
}

/** يحاول trips-without-driver أولاً ثم trips — بدون GET على TripWithout (405) */
export async function fetchTripDetailsById(id) {
  const enc = encodeURIComponent(String(id ?? "").trim());
  let supportsAddPayment = false;
  let trip = await fetchTripJsonIfOk(`trips-without-driver/${enc}`);
  if (trip) {
    supportsAddPayment = true;
  } else {
    trip = await fetchTripJsonIfOk(`trips/${enc}`);
  }
  if (!trip) throw new Error("فشل تحميل الرحلة");
  return { trip, supportsAddPayment };
}

export function buildTerminatedWithoutDriverPayload({
  collectedAmount,
  newCommission,
  action,
  nextPaymentDate,
  nextPaymentAmount,
}) {
  const payload = {
    status: "terminated",
    actual_collected_amount: collectedAmount,
    new_commission: newCommission,
  };
  if (action === "next_payment" && nextPaymentDate) {
    payload.next_payment_date = nextPaymentDate;
    const amt = Number(nextPaymentAmount);
    if (Number.isFinite(amt) && amt > 0) {
      payload.next_payment_amount = amt;
    }
  }
  return payload;
}

function appendTerminatedSettlementFields(fd, opts) {
  const {
    collectedAmount,
    newCommission,
    action,
    nextPaymentDate,
    nextPaymentAmount,
    reason,
  } = opts;
  fd.append("actual_collected_amount", String(collectedAmount ?? ""));
  fd.append("collected_amount", String(collectedAmount ?? ""));
  fd.append("amount_collected", String(collectedAmount ?? ""));
  fd.append("new_commission", String(newCommission ?? ""));
  fd.append("our_commission", String(newCommission ?? ""));
  if (action === "next_payment") {
    if (nextPaymentDate) fd.append("next_payment_date", nextPaymentDate);
    const amt = Number(nextPaymentAmount);
    if (Number.isFinite(amt) && amt > 0) {
      fd.append("next_payment_amount", String(amt));
    }
  }
  if (reason?.trim()) fd.append("cancel_reason", reason.trim());
}

function appendKnslSettlementFields(fd, opts) {
  const {
    collectedAmount,
    newCommission,
    action,
    nextPaymentDate,
    nextPaymentAmount,
    reason,
  } = opts;
  fd.append("collected_amount", String(collectedAmount ?? ""));
  fd.append("amount_collected", String(collectedAmount ?? ""));
  fd.append("new_commission", String(newCommission ?? ""));
  fd.append("our_commission", String(newCommission ?? ""));
  if (action === "next_payment") {
    if (nextPaymentDate) fd.append("next_payment_date", nextPaymentDate);
    const amt = Number(nextPaymentAmount);
    if (Number.isFinite(amt) && amt > 0) {
      fd.append("next_payment_amount", String(amt));
    }
  }
  if (reason?.trim()) fd.append("cancel_reason", reason.trim());
}

/** نفس طريقة التعديل — PUT مع trip_status بالعربي */
export async function updateTripStatus(trip, tripStatus, reason = "", knslExtra = null) {
  const fd = new FormData();
  fd.append("_method", "PUT");
  fd.append("trip_status", tripStatus);

  if (isTerminatedTripStatusValue(tripStatus)) {
    fd.append("status", "terminated");
  } else if (isCancelledTripStatusValue(tripStatus)) {
    fd.append("status", "cancelled");
  }

  if (reason?.trim() && !knslExtra) {
    fd.append("cancel_reason", reason.trim());
  }
  if (knslExtra) {
    if (knslExtra.terminated) {
      appendTerminatedSettlementFields(fd, { ...knslExtra, reason: knslExtra.reason ?? reason });
    } else {
      appendKnslSettlementFields(fd, { ...knslExtra, reason: knslExtra.reason ?? reason });
    }
  }

  const tracking = await fetchTrackingActor();
  applyTrackingActorToFormData(fd, tracking);

  const res = await fetch(`${API_BASE}/trips/${trip.id}`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: fd,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      json?.message ||
      json?.error ||
      (typeof json?.errors === "object"
        ? Object.values(json.errors).flat().join(" — ")
        : null) ||
      `خطأ ${res.status}`;
    throw new Error(msg);
  }

  if (isAssignPendingApprovalResponse(json)) {
    return {
      pendingApproval: true,
      message: json?.message,
      tripEditRequestId: json?.trip_edit_request_id ?? json?.request_id,
      ...json,
    };
  }

  return fetchTripById(trip.id);
}

/** حالة متكنسلة مع حقول التسوية */
export async function submitTripKnslStatus(trip, options) {
  const {
    isOfferedTrip,
    collectedAmount,
    newCommission,
    action,
    nextPaymentDate,
    nextPaymentAmount,
    reason,
  } = options;

  if (isOfferedTrip) {
    const payload = buildTerminatedWithoutDriverPayload({
      collectedAmount,
      newCommission,
      action,
      nextPaymentDate,
      nextPaymentAmount,
    });
    if (reason?.trim()) payload.cancel_reason = reason.trim();

    const res = await fetch(`${API_BASE}/TripWithout/${trip.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(
        applyTrackingActorToPayload(payload, await fetchTrackingActor()),
      ),
    });
    const json = await parseJsonResponse(res);
    if (!res.ok) {
      const msg =
        json?.message ||
        json?.error ||
        (typeof json?.errors === "object"
          ? Object.values(json.errors).flat().join(" — ")
          : null) ||
        `خطأ ${res.status}`;
      throw new Error(msg);
    }
    const updated = normalizeTripResponse(json);
    let tripRow = updated?.id ? updated : null;
    if (!tripRow) {
      tripRow = await fetchTripWithoutDriverById(trip.id).catch(() => fetchTripById(trip.id));
    }
    return { ...json, trip: normalizeWithoutDriverTrip(tripRow), message: json?.message };
  }

  const tripStatus = "متكنسلة";
  const updated = await updateTripStatus(trip, tripStatus, reason, {
    collectedAmount,
    newCommission,
    action,
    nextPaymentDate,
    nextPaymentAmount,
    walletRefundAmount,
    reason,
    terminated: true,
  });
  return { trip: updated?.trip ?? updated, message: "تم تسجيل حالة متكنسلة" };
}

function toDateInputValue(value) {
  if (value == null || value === "") return "";
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return "";
}

export function buildTripEditForm(trip) {
  if (!trip) {
    return {
      trip_date: "",
      total_price: "",
      trip_status: "",
      amount_paid: "",
      transfer_method: "",
      bank_name: "",
      account_number: "",
      commission_transfer_date: "",
      assisted_by: "",
      cancel_by: "",
      cancel_reason: "",
      cancel_date: "",
      sales_ids: [],
    };
  }

  const salesIds = Array.isArray(trip.sales)
    ? trip.sales.map((s) => String(s.id)).filter(Boolean)
    : [];

  return {
    trip_date: toDateInputValue(trip.trip_date),
    total_price: trip.total_price ?? "",
    trip_status: trip.trip_status ?? trip.status ?? "",
    amount_paid: trip.amount_paid ?? "",
    transfer_method: trip.transfer_method ?? "",
    bank_name: trip.bank_name ?? "",
    account_number: trip.account_number ?? "",
    commission_transfer_date: trip.commission_transfer_date ?? "",
    assisted_by: trip.assisted_by ?? "",
    cancel_by: trip.cancel_by ?? trip.cancelled_by ?? "",
    cancel_reason: trip.cancel_reason ?? "",
    cancel_date: toDateInputValue(trip.cancel_date),
    sales_ids: salesIds,
  };
}

const OFFERED_STATUS_OPTIONS = WITHOUT_DRIVER_CHANGE_STATUS_OPTIONS;

const TRIP_STATUS_TO_EDIT_STATUS = {
  on_hold: "on_hold",
  pending: "pending",
  completed: "completed",
  terminated: "terminated",
  cancelled: "cancelled",
  offered: "pending",
  active: "pending",
  suspended: "on_hold",
  in_progress: "pending",
  progress: "pending",
  knsl: "terminated",
  cancel: "cancelled",
  معلقة: "on_hold",
  موقوفة: "on_hold",
  نشط: "pending",
  معروضة: "pending",
  "قيد التنفيذ": "pending",
  تم: "completed",
  تمت: "completed",
  ملغية: "cancelled",
  كنسل: "terminated",
  متكنسلة: "terminated",
};

function resolveTripEditStatus(trip) {
  return resolveWithoutDriverEditStatus(trip);
}

export { OFFERED_STATUS_OPTIONS, resolveTripEditStatus };

/** تحويل أي صيغة وقت إلى HH:MM لحقل type="time" */
function toTimeInputValue(raw) {
  if (raw == null || raw === "") return "";
  const s = String(raw).trim();
  if (!s || s === "null" || s === "undefined") return "";

  const iso = s.match(/T(\d{1,2}):(\d{2})/);
  if (iso) {
    return `${String(Number(iso[1])).padStart(2, "0")}:${iso[2]}`;
  }

  const m12 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (m12) {
    let h = Number(m12[1]);
    const min = m12[2];
    const ap = m12[3].toUpperCase();
    if (ap === "PM" && h < 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    return `${String(h).padStart(2, "0")}:${min}`;
  }

  const m24 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?/);
  if (m24) {
    return `${String(Number(m24[1])).padStart(2, "0")}:${m24[2]}`;
  }

  return "";
}

function pickTripReturnTime(trip) {
  const primary =
    trip?.["الراكب الاساسى"]
    ?? trip?.["الراكب الأساسي"]
    ?? trip?.main_passenger
    ?? null;
  return (
    trip?.return_time
    ?? trip?.end_time
    ?? trip?.arrival_time
    ?? primary?.return_time
    ?? primary?.end_time
    ?? ""
  );
}

function formatOperationDaysText(trip) {
  const raw = trip?.operation_days ?? trip?.days ?? trip?.operating_days;
  if (Array.isArray(raw)) return raw.filter(Boolean).join("، ");
  if (typeof raw === "string") return raw.trim();
  return "";
}

export function buildOfferedTripEditForm(trip) {
  if (!trip) {
    return {
      trip_date: "",
      from: "",
      to: "",
      trip_type: "",
      route_type: "",
      route_direction: "",
      subscription_type: "",
      total_price: "",
      our_commission: "",
      departure_time: "",
      return_time: "",
      trip_notes: "",
      status: "pending",
      driver_id: "",
      passengers_count: "",
      operation_days_text: "",
      sales_ids: [],
    };
  }

  const salesIds = Array.isArray(trip.sales)
    ? trip.sales.map((s) => String(s.id)).filter(Boolean)
    : [];

  return {
    trip_date: toDateInputValue(trip.trip_date),
    from: trip.from ?? "",
    to: trip.to ?? "",
    trip_type: trip.trip_type ?? "",
    route_type: trip.route_type ?? "",
    route_direction: trip.route_direction ?? "",
    subscription_type: trip.subscription_type ?? "",
    total_price: trip.total_price ?? "",
    our_commission: trip.our_commission ?? "",
    departure_time: toTimeInputValue(trip.departure_time ?? trip.start_time),
    return_time: toTimeInputValue(pickTripReturnTime(trip)),
    trip_notes: trip.trip_notes ?? trip.notes ?? "",
    status: resolveTripEditStatus(trip),
    driver_id: String(trip.driver?.id ?? trip.driver_id ?? ""),
    passengers_count: trip.passengers_count ?? "",
    operation_days_text: formatOperationDaysText(trip),
    sales_ids: salesIds,
  };
}

function formatApiTimeValue(value) {
  if (!value) return null;
  const v = String(value).trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(v)) return v;
  if (/^\d{2}:\d{2}$/.test(v)) return `${v}:00`;
  return v;
}

export function buildOfferedTripUpdatePayload(form, original) {
  const payload = {};
  const setIfChanged = (key, val, origKey = key) => {
    if (!valuesEqual(val, original?.[origKey])) payload[key] = val;
  };

  setIfChanged("trip_date", toDateInputValue(form.trip_date));
  setIfChanged("from", form.from);
  setIfChanged("to", form.to);
  setIfChanged("trip_type", form.trip_type);
  setIfChanged("route_type", form.route_type);
  setIfChanged("route_direction", form.route_direction);
  setIfChanged("subscription_type", form.subscription_type);
  setIfChanged("total_price", form.total_price);
  setIfChanged("our_commission", form.our_commission);
  setIfChanged("trip_notes", form.trip_notes);
  setIfChanged("status", form.status);
  setIfChanged("driver_id", form.driver_id);
  setIfChanged("passengers_count", form.passengers_count);

  const dep = formatApiTimeValue(form.departure_time);
  const origDep = formatApiTimeValue(original?.departure_time);
  if (dep && !valuesEqual(dep, origDep)) payload.departure_time = dep;

  const ret = formatApiTimeValue(form.return_time);
  const origRet = formatApiTimeValue(original?.return_time);
  if (ret && !valuesEqual(ret, origRet)) payload.return_time = ret;

  const newDays = String(form.operation_days_text ?? "").trim();
  const origDays = String(original?.operation_days_text ?? "").trim();
  // أيام التشغيل اختيارية — نرسلها فقط لو اتغيّرت (ومسموح تبقى فاضي)
  if (!valuesEqual(newDays, origDays)) {
    if (newDays) {
      payload.operation_days = newDays
        .split(/[،,]/)
        .map((s) => s.trim())
        .filter(Boolean);
      payload.trip_days_count = payload.operation_days.length;
    }
    // لو اتمسحت الأيام: ما نجبّرش إرسالها — التعديل بدون أيام مسموح
  }

  const origSales = [...(original?.sales_ids ?? [])].map(String).sort().join(",");
  const newSales = [...(form.sales_ids ?? [])].map(String).sort().join(",");
  if (origSales !== newSales && Array.isArray(form.sales_ids)) {
    payload.sales_ids = form.sales_ids;
  }

  return payload;
}

/** PUT /api/TripWithout/{id} — تعديل رحلة */
export async function updateOfferedTrip(tripId, form, original) {
  const payload = buildOfferedTripUpdatePayload(form, original);
  if (!Object.keys(payload).length) {
    const trip = await fetchTripWithoutDriverById(tripId).catch(() => fetchTripById(tripId));
    return { trip, message: "لا توجد تغييرات" };
  }

  const res = await fetch(`${API_BASE}/TripWithout/${tripId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(
      applyTrackingActorToPayload(payload, await fetchTrackingActor()),
    ),
  });
  const json = await parseJsonResponse(res);
  const updated = normalizeTripResponse(json);
  let trip = updated?.id ? updated : null;
  if (!trip) {
    trip = await fetchTripWithoutDriverById(tripId).catch(() => fetchTripById(tripId));
  }
  if (isAssignPendingApprovalResponse(json)) {
    return {
      pendingApproval: true,
      message: json?.message,
      trip,
      ...json,
    };
  }
  return { ...json, trip, message: json?.message };
}

function valuesEqual(a, b) {
  return String(a ?? "").trim() === String(b ?? "").trim();
}

export function buildTripUpdateFormData(form, original) {
  const fd = new FormData();
  fd.append("_method", "PUT");

  const set = (key, val) => {
    if (val != null && val !== "") fd.append(key, String(val));
  };

  const setIfChanged = (key, val, orig) => {
    if (!valuesEqual(val, orig)) set(key, val);
  };

  setIfChanged("trip_date", toDateInputValue(form.trip_date), toDateInputValue(original?.trip_date));
  setIfChanged("trip_status", form.trip_status, original?.trip_status);
  setIfChanged("total_price", form.total_price, original?.total_price);
  setIfChanged("transfer_method", form.transfer_method, original?.transfer_method);
  setIfChanged("bank_name", form.bank_name, original?.bank_name);
  setIfChanged("account_number", form.account_number, original?.account_number);
  setIfChanged("commission_transfer_date", form.commission_transfer_date, original?.commission_transfer_date);
  setIfChanged("assisted_by", form.assisted_by, original?.assisted_by);
  setIfChanged("cancel_by", form.cancel_by, original?.cancel_by);
  setIfChanged("cancel_reason", form.cancel_reason, original?.cancel_reason);
  setIfChanged("cancel_date", toDateInputValue(form.cancel_date), toDateInputValue(original?.cancel_date));

  const origSales = [...(original?.sales_ids ?? [])].map(String).sort().join(",");
  const newSales = [...(form.sales_ids ?? [])].map(String).sort().join(",");
  if (origSales !== newSales && Array.isArray(form.sales_ids)) {
    form.sales_ids.forEach((id) => {
      if (id) fd.append("sales_ids[]", String(id));
    });
  }

  return fd;
}

export async function updateTrip(tripId, form, original) {
  const fd = buildTripUpdateFormData(form, original);
  const tracking = await fetchTrackingActor();
  applyTrackingActorToFormData(fd, tracking);
  const res = await fetch(`${API_BASE}/trips/${tripId}`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: fd,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      json?.message ||
      json?.error ||
      (typeof json?.errors === "object"
        ? Object.values(json.errors).flat().join(" — ")
        : null) ||
      `خطأ ${res.status}`;
    throw new Error(msg);
  }
  return fetchTripById(tripId);
}

async function parseJsonResponse(res) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      json?.message ||
      json?.error ||
      (typeof json?.errors === "object"
        ? Object.values(json.errors).flat().join(" — ")
        : null) ||
      `خطأ ${res.status}`;
    throw new Error(msg);
  }
  return json;
}

function extractCreatedTripId(json) {
  const trip = normalizeTripResponse(json);
  const id = trip?.id ?? json?.id ?? json?.data?.id ?? json?.trip_id ?? null;
  if (id == null || id === "") return null;
  return String(id);
}

function tripHasSalesAttached(trip) {
  if (!trip || typeof trip !== "object") return false;
  if (Array.isArray(trip.sales) && trip.sales.length > 0) return true;
  if (Array.isArray(trip.sales_ids) && trip.sales_ids.length > 0) return true;
  return false;
}

/** ربط sales_ids برحلة معروضة — JSON ثم FormData (sales_ids[]) إن لزم */
async function attachSalesIdsToOfferedTrip(tripId, salesIds) {
  const ids = [
    ...new Set(
      (Array.isArray(salesIds) ? salesIds : [])
        .map((id) => String(id ?? "").trim())
        .filter(Boolean),
    ),
  ];
  if (!tripId || !ids.length) {
    throw new Error("sales_ids مطلوب — اختر سيلز واحد على الأقل من مسؤولي المبيعات");
  }

  const jsonBody = await withApiActorPayload({ sales_ids: ids });
  let res = await fetch(`${API_BASE}/TripWithout/${encodeURIComponent(String(tripId))}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(jsonBody),
  });

  if (!res.ok) {
    const fd = new FormData();
    fd.append("_method", "PUT");
    ids.forEach((id) => fd.append("sales_ids[]", id));
    await withApiActorFormData(fd);
    res = await fetch(`${API_BASE}/TripWithout/${encodeURIComponent(String(tripId))}`, {
      method: "POST",
      headers: { Accept: "application/json" },
      body: fd,
    });
  }

  await parseJsonResponse(res);

  const trip = await fetchTripWithoutDriverById(tripId).catch(() => null);
  if (!tripHasSalesAttached(trip)) {
    throw new Error(
      "تم إنشاء الرحلة لكن لم يُربط السيلز — راجع اختيار مسؤولي المبيعات أو عدّل الرحلة",
    );
  }
  return trip;
}

/** POST /api/tripwithoutdriver/create — sales_ids إجباري (مصفوفة غير فارغة) */
export async function createTripWithoutDriver(payload) {
  const body = await withApiActorPayload(payload ?? {});

  const salesIds = [
    ...new Set(
      (Array.isArray(body.sales_ids) ? body.sales_ids : [])
        .map((id) => String(id ?? "").trim())
        .filter(Boolean),
    ),
  ];
  if (!salesIds.length) {
    throw new Error("sales_ids مطلوب — اختر سيلز واحد على الأقل من مسؤولي المبيعات");
  }
  const creatorId = String(body.sales_id ?? body.sale_id ?? salesIds[0] ?? "").trim();
  if (!creatorId) {
    throw new Error("لا يمكن تحديد الموظف — سجّل الدخول مرة أخرى");
  }

  // sales_ids مش اختياري — لازم يتبعت في كل create زي Postman
  const requestBody = {
    ...body,
    sales_ids: salesIds,
    sales_id: creatorId,
    sale_id: creatorId,
  };
  if (!Array.isArray(requestBody.sales_ids) || requestBody.sales_ids.length === 0) {
    throw new Error("sales_ids مطلوب — اختر سيلز واحد على الأقل من مسؤولي المبيعات");
  }

  const res = await fetch(`${API_BASE}/tripwithoutdriver/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(requestBody),
  });
  const json = await parseJsonResponse(res);

  const created = normalizeTripResponse(json);
  if (tripHasSalesAttached(created)) {
    return json;
  }

  const tripId = extractCreatedTripId(json);
  if (!tripId) {
    throw new Error(
      "تم الإنشاء بدون معرّف رحلة ولا يمكن ربط السيلز — تحقّق من الاستجابة",
    );
  }

  const trip = await attachSalesIdsToOfferedTrip(tripId, salesIds);
  return { ...json, data: trip, trip };
}

/** DELETE /api/trip-without-driver/{id} — مع sale_id / sales_id و account_id اختياري للتتبع */
export async function deleteTripWithoutDriver(tripId) {
  const actor = await fetchApiActorContext();
  const qs = new URLSearchParams();
  if (actor.sales_id) {
    qs.set("sales_id", String(actor.sales_id));
    qs.set("sale_id", String(actor.sales_id));
  }
  if (actor.account_id) qs.set("account_id", String(actor.account_id));
  const query = qs.toString();
  const url = `${API_BASE}/trip-without-driver/${tripId}${query ? `?${query}` : ""}`;
  const res = await fetch(url, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  return parseJsonResponse(res);
}

/** POST /api/trip/passenger/request-add */
export async function requestAddPassenger(payload) {
  const body = { ...payload };
  if (body.customer_id != null && body.customer_id !== "") {
    const cid = Number(body.customer_id);
    if (Number.isNaN(cid) || cid <= 0) {
      throw new Error("معرّف العميل غير صالح — اختر العميل من القائمة");
    }
    body.customer_id = cid;
  }
  if (body.gender === "ذكر") body.gender = "male";
  if (body.gender === "أنثى") body.gender = "female";

  const res = await fetch(`${API_BASE}/trip/passenger/request-add`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(await withApiActorPayload(body)),
  });
  return parseJsonResponse(res);
}

/** POST /api/trip/passenger/request-delete — يتطلب trip_id + customer_id */
export async function requestDeletePassenger({ tripId, customerId, passengerId }) {
  const body = { trip_id: Number(tripId) };

  const cid = customerId ?? null;
  if (cid != null && cid !== "") {
    body.customer_id = Number(cid);
  } else if (passengerId != null && passengerId !== "") {
    body.customer_id = Number(passengerId);
  }

  if (body.customer_id == null || Number.isNaN(body.customer_id)) {
    throw new Error("لا يمكن تحديد العميل المراد حذفه من الرحلة");
  }

  const res = await fetch(`${API_BASE}/trip/passenger/request-delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(await withApiActorPayload(body)),
  });
  return parseJsonResponse(res);
}

/** GET /api/passenger-requests */
export async function fetchPassengerRequests(status) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`${API_BASE}/passenger-requests${qs}`, {
    headers: { Accept: "application/json" },
  });
  const json = await parseJsonResponse(res);
  if (Array.isArray(json)) return json;
  return json?.data ?? json?.requests ?? [];
}

/** POST /api/trip/passenger/request-action/{id} — status: approved | rejected */
export async function passengerRequestAction(requestId, status) {
  const id = String(requestId ?? "").trim();
  if (!id) throw new Error("معرّف الطلب غير صالح");
  const res = await fetch(`${API_BASE}/trip/passenger/request-action/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(await withApiActorPayload({ status })),
  });
  return parseJsonResponse(res);
}

import { fetchCustomersList } from "./customerService.js";

/** @deprecated استخدم fetchCustomersList */
export async function fetchAllCustomers() {
  return fetchCustomersList();
}
