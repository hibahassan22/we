/**
 * حالات trip_without_drivers.status (ENUM)
 * ملغية = cancelled | متكنسلة = terminated
 */
export const WITHOUT_DRIVER_CHANGE_STATUS_OPTIONS = [
  { value: "on_hold", label: "معلقة" },
  { value: "pending", label: "نشط" },
  { value: "completed", label: "تمت" },
  { value: "cancelled", label: "ملغية" },
  { value: "terminated", label: "متكنسلة" },
];

export const WITHOUT_DRIVER_STATUS_LABEL = {
  on_hold: "معلقة",
  pending: "نشط",
  completed: "تمت",
  cancelled: "ملغية",
  terminated: "متكنسلة",
};

export const WITHOUT_DRIVER_STATUS_BADGE = {
  on_hold: { label: "معلقة", color: "bg-amber-600" },
  pending: { label: "نشط", color: "bg-blue-600" },
  completed: { label: "تمت", color: "bg-green-600" },
  cancelled: { label: "ملغية", color: "bg-red-600" },
  terminated: { label: "متكنسلة", color: "bg-rose-700" },
};

const EDIT_STATUS_RESOLVE = {
  on_hold: "on_hold",
  pending: "pending",
  completed: "completed",
  terminated: "terminated",
  cancelled: "cancelled",
  offered: "pending",
  active: "pending",
  suspended: "on_hold",
  progress: "pending",
  in_progress: "pending",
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
  متكنسلة: "terminated",
  كنسل: "terminated",
};

/** عربي (رحلات مسندة) → API */
export const ARABIC_TRIP_STATUS_TO_WITHOUT_API = {
  معلقة: "on_hold",
  نشط: "pending",
  تمت: "completed",
  ملغية: "cancelled",
  متكنسلة: "terminated",
};

export function withoutDriverStatusToArabic(status) {
  const k = String(status ?? "").toLowerCase();
  if (WITHOUT_DRIVER_STATUS_LABEL[k]) return WITHOUT_DRIVER_STATUS_LABEL[k];
  if (EDIT_STATUS_RESOLVE[status] && WITHOUT_DRIVER_STATUS_LABEL[EDIT_STATUS_RESOLVE[status]]) {
    return WITHOUT_DRIVER_STATUS_LABEL[EDIT_STATUS_RESOLVE[status]];
  }
  return null;
}

export function resolveWithoutDriverEditStatus(trip) {
  const raw = trip?.status ?? trip?.trip_status;
  if (raw == null || raw === "") return "pending";
  if (EDIT_STATUS_RESOLVE[raw] != null) return EDIT_STATUS_RESOLVE[raw];
  const k = String(raw).toLowerCase();
  if (EDIT_STATUS_RESOLVE[k] != null) return EDIT_STATUS_RESOLVE[k];
  return "pending";
}

export function offeredTripStatusBadge(status) {
  const k = String(status ?? "").toLowerCase();
  if (WITHOUT_DRIVER_STATUS_BADGE[k]) return WITHOUT_DRIVER_STATUS_BADGE[k];
  if (k === "offered" || k === "active") {
    return { label: "—", color: "bg-gray-300" };
  }
  const ar = withoutDriverStatusToArabic(k);
  if (ar) {
    const apiKey = Object.entries(WITHOUT_DRIVER_STATUS_LABEL).find(([, v]) => v === ar)?.[0];
    if (apiKey && WITHOUT_DRIVER_STATUS_BADGE[apiKey]) return WITHOUT_DRIVER_STATUS_BADGE[apiKey];
    return { label: ar, color: "bg-gray-500" };
  }
  return { label: status ?? "—", color: "bg-gray-500" };
}

const TRIP_STATUS_API_KEYS = new Set([
  "pending",
  "on_hold",
  "completed",
  "terminated",
  "cancelled",
]);

export function resolveTripStatusApiKey(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return null;

  if (ARABIC_TRIP_STATUS_TO_WITHOUT_API[trimmed]) {
    return ARABIC_TRIP_STATUS_TO_WITHOUT_API[trimmed];
  }

  const k = trimmed.toLowerCase();
  if (TRIP_STATUS_API_KEYS.has(k)) return k;

  return null;
}

/** عرض الحالة — pending نشط، on_hold معلقة، completed تمت، cancelled ملغية، terminated متكنسلة */
export function tripStatusDisplayBadge(raw) {
  const key = resolveTripStatusApiKey(raw);
  if (key && WITHOUT_DRIVER_STATUS_BADGE[key]) {
    return WITHOUT_DRIVER_STATUS_BADGE[key];
  }
  return { label: "—", color: "bg-gray-400" };
}

/** ملغية — API cancelled */
export function isCancelledTripStatusValue(value) {
  const raw = String(value ?? "").trim();
  const v = raw.toLowerCase();
  return raw === "ملغية" || v === "cancelled" || v === "cancel";
}

/** متكنسلة — API terminated (تسوية) */
export function isTerminatedTripStatusValue(value) {
  const raw = String(value ?? "").trim();
  const k = raw.toLowerCase();
  return raw === "متكنسلة" || k === "terminated" || k === "knsl" || raw === "كنسل";
}

export function getTripListStatusFilterLabel(raw) {
  const badge = tripStatusDisplayBadge(raw);
  return badge.label === "—" ? null : badge.label;
}

export function assignedTripStatusListBadge(tripStatus) {
  const raw = String(tripStatus ?? "").trim();
  if (!raw) return null;
  const badge = tripStatusDisplayBadge(raw);
  if (badge.label === "—") return null;
  return badge;
}
