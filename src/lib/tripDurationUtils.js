function parseDate(value) {
  if (value == null || value === "") return null;
  const s = String(value).trim();
  const d = new Date(s.includes("T") ? s : s.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) {
    const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) {
      const d2 = new Date(`${m[1]}T12:00:00`);
      return Number.isNaN(d2.getTime()) ? null : d2;
    }
    return null;
  }
  return d;
}

function dayDiffInclusive(start, end) {
  if (!start || !end) return null;
  const ms = 86400000;
  const a = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const b = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  const n = Math.round((b - a) / ms) + 1;
  return n > 0 ? n : 0;
}

function fmtDate(d) {
  if (!d) return "—";
  return d.toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric" });
}

/** المدة الفعلية — من إنشاء/بداية الرحلة حتى نهايتها المتفق عليها */
export function getTripPlannedDuration(trip) {
  const start = parseDate(
    trip?.start_date ?? trip?.date_from ?? trip?.trip_date ?? trip?.created_at,
  );
  let end = parseDate(trip?.end_date ?? trip?.date_to ?? trip?.return_date);
  if (!end && Array.isArray(trip?.operation_days) && trip.operation_days.length) {
    end = parseDate(trip.operation_days[trip.operation_days.length - 1]);
  }
  let days =
    trip?.trip_days_count != null && trip.trip_days_count !== ""
      ? Number(trip.trip_days_count)
      : null;
  if (!Number.isFinite(days) && Array.isArray(trip?.operation_days) && trip.operation_days.length) {
    days = trip.operation_days.length;
  }
  if (!Number.isFinite(days) && start && end) {
    days = dayDiffInclusive(start, end);
  }
  return {
    start,
    end,
    days: Number.isFinite(days) ? days : null,
    label: `${fmtDate(start)} → ${fmtDate(end)}${days != null ? ` (${days} يوم)` : ""}`,
  };
}

/** المدة المحققة — من بداية الرحلة حتى تاريخ الإلغاء (اليوم) */
export function getTripAchievedDuration(trip, asOf = new Date()) {
  const planned = getTripPlannedDuration(trip);
  const start = planned.start ?? parseDate(trip?.created_at);
  const end = parseDate(asOf) ?? new Date();
  const achievedDays = start ? dayDiffInclusive(start, end) : null;
  const plannedDays = planned.days;
  const remainingDays =
    plannedDays != null && achievedDays != null
      ? Math.max(0, plannedDays - achievedDays)
      : null;
  return {
    start,
    end,
    achievedDays,
    remainingDays,
    label: `${fmtDate(start)} → ${fmtDate(end)}${
      achievedDays != null ? ` (${achievedDays} يوم` : ""
    }${remainingDays != null && achievedDays != null ? ` — متبقي ${remainingDays} يوم)` : achievedDays != null ? ")" : ""}`,
  };
}
