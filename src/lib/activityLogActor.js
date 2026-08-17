import { resolveSalesDisplayName } from "../services/salesService.js";

function pick(...vals) {
  for (const v of vals) {
    if (v == null || v === "") continue;
    const s = String(v).trim();
    if (s) return s;
  }
  return "";
}

function nestedRecord(log, keys) {
  for (const k of keys) {
    const o = log?.[k];
    if (o && typeof o === "object" && !Array.isArray(o)) return o;
  }
  return null;
}

/** حقول التتبع كما يرسلها الـ API (sale_id / account_id) */
export function extractActivityLogActorRaw(log) {
  const meta = nestedRecord(log, [
    "metadata",
    "meta",
    "payload",
    "changes",
    "context",
    "actor",
    "extra",
  ]);

  const saleId = pick(
    log?.sales_id,
    log?.sale_id,
    log?.saleId,
    log?.salesId,
    meta?.sale_id,
    meta?.sales_id,
    log?.sales_user?.id,
    log?.sales_user?.sales_id,
    log?.sales_user?.uid,
    log?.sales_user?.user_id,
  );

  const accountId = pick(
    log?.account_id,
    log?.accountId,
    meta?.account_id,
    log?.platform_account_id,
    log?.account?.id,
  );

  const employeeName = pick(
    log?.employee_name,
    log?.employeeName,
    meta?.employee_name,
    log?.sales_user?.name,
    log?.sales_user?.full_name,
    log?.performed_by_name,
    log?.performed_by,
    log?.user_name,
    log?.admin?.name,
  );

  const accountName = pick(
    log?.account_name,
    log?.platform_account_name,
    meta?.account_name,
    log?.account?.name,
    log?.account?.account_name,
  );

  return { saleId, accountId, employeeName, accountName };
}

/** خريطة account_id → اسم من GET /api/accounts */
export function buildPlatformAccountNameById(accounts = []) {
  const map = new Map();
  for (const acc of accounts) {
    if (!acc || acc.id == null || acc.id === "") continue;
    const id = String(acc.id);
    const name = String(acc.name ?? acc.account_name ?? "").trim();
    map.set(id, name || `أكونت #${id}`);
  }
  return map;
}

/** أسماء/معرّفات السائقين — لا تُعرض أبداً كـ «بواسطة» */
export function buildDriverActorBlocklist(driversList = []) {
  const block = new Set(["سائق", "السائق", "driver"]);
  for (const d of driversList) {
    if (!d) continue;
    if (d.id != null && d.id !== "") block.add(String(d.id));
    const full = [d.name, d.last_name].filter(Boolean).join(" ").trim();
    if (full) block.add(full);
    if (d.name) block.add(String(d.name).trim());
  }
  return block;
}

function isDriverActorLabel(label, driverActorBlocklist) {
  const s = String(label ?? "").trim();
  if (!s) return false;
  if (driverActorBlocklist?.has(s)) return true;
  return /^(سائق|السائق|driver)$/i.test(s);
}

function matchesLogDriver(log, label) {
  const s = String(label ?? "").trim();
  if (!s) return false;
  const driverId = String(log?.driver_id ?? log?.driver?.id ?? "").trim();
  if (driverId && s === driverId) return true;
  const driverName = String(log?.driver?.name ?? log?.driver_name ?? "").trim();
  if (driverName && s === driverName) return true;
  const driverFull = [log?.driver?.name, log?.driver?.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  return Boolean(driverFull && s === driverFull);
}

function shouldUseEmployeeName(log, name, driverActorBlocklist) {
  const s = String(name ?? "").trim();
  if (!s) return false;
  if (isDriverActorLabel(s, driverActorBlocklist)) return false;
  if (matchesLogDriver(log, s)) return false;
  return true;
}

/**
 * عرض الموظف والأكونت في سجل النشاطات.
 * «بواسطة» = من نفّذ العملية (أدمن/سيلز) عبر sale_id — وليس السائق.
 * @returns {{ saleId: string, accountId: string, employeeLabel: string, accountLabel: string }}
 */
export function resolveActivityLogActorDisplay(
  log,
  { salesByKey, accountNameById, driverActorBlocklist } = {},
) {
  const raw = extractActivityLogActorRaw(log);

  let employeeLabel = resolveSalesDisplayName(raw.saleId, salesByKey);
  if (
    !employeeLabel
    && shouldUseEmployeeName(log, raw.employeeName, driverActorBlocklist)
  ) {
    employeeLabel = raw.employeeName;
  }
  if (!employeeLabel && raw.saleId) {
    employeeLabel = raw.saleId;
  }

  let accountLabel = raw.accountName;
  if (!accountLabel && raw.accountId && accountNameById) {
    accountLabel = accountNameById.get(String(raw.accountId)) ?? "";
  }
  if (!accountLabel && raw.accountId) {
    accountLabel = `أكونت #${raw.accountId}`;
  }
  return {
    saleId: raw.saleId,
    accountId: raw.accountId,
    employeeLabel,
    accountLabel,
  };
}

/** نص للبحث في السجل */
export function activityLogActorSearchText(display) {
  if (!display) return "";
  return [
    display.employeeLabel,
    display.saleId,
    display.accountId,
    display.accountLabel,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}
