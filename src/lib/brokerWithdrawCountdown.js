const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

function parseTripDate(value) {
  if (!value) return null;
  const raw = String(value).trim();
  const d = new Date(raw.includes("T") ? raw : `${raw}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** عدّاد شهر من تاريخ إنشاء الرحلة (created_at) حتى يتاح السحب */
export function getBrokerWithdrawCountdown(createdAt, nowMs = Date.now()) {
  const start = parseTripDate(createdAt);
  if (!start) {
    return { ready: false, daysRemaining: null, label: "—", unlockAt: null };
  }
  const unlockAt = start.getTime() + MONTH_MS;
  const diff = unlockAt - nowMs;
  if (diff <= 0) {
    return { ready: true, daysRemaining: 0, label: "0 يوم", unlockAt: new Date(unlockAt) };
  }
  const daysRemaining = Math.ceil(diff / (24 * 60 * 60 * 1000));
  return {
    ready: false,
    daysRemaining,
    label: `${daysRemaining} يوم`,
    unlockAt: new Date(unlockAt),
  };
}
