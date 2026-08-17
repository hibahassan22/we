const STORAGE_KEY = "drivo_driver_banking";

function readStoredDrivers() {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function writeStoredDrivers(data) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

/** تحويل أرقام عربية / فاصلة عشرية */
export function parseWalletBalance(input) {
  if (input == null || input === "") return NaN;
  let s = String(input).trim();
  s = s.replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
  s = s.replace(/[٫،]/g, ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** سالب = مديون (غير مؤهل) — صفر أو موجب = مؤهل */
export function isWalletBalanceDebtor(input) {
  const n = parseWalletBalance(input);
  return Number.isFinite(n) && n < 0;
}

export function bankingStatusFromBalance(balance) {
  return isWalletBalanceDebtor(balance) ? "غير مؤهل" : "مؤهل";
}

function apiIndicatesDebtor(status) {
  if (status == null || status === "") return false;
  const s = String(status).trim().toLowerCase();
  return (
    s.includes("غير مؤهل")
    || s.includes("مديون")
    || s === "debtor"
    || s === "indebted"
  );
}

/** توحيد الرصيد: مديونية API أحياناً تُرسل موجبة مع حالة غير مؤهل */
function reconcileSignedBalance(balance, statusHint) {
  if (!Number.isFinite(balance)) return 0;
  if (apiIndicatesDebtor(statusHint) && balance > 0) {
    return -Math.abs(balance);
  }
  return balance;
}

function createMockBankingData() {
  return {
    balance: 0,
    bankingStatus: "مؤهل",
    isDebtor: false,
  };
}

const DRIVER_FINANCIAL_KEYS = [
  "wallet_balance",
  "balance",
  "bank_balance",
  "recharge_wallet",
  "total_dues",
  "rewards_balance",
  "bank_status",
  "banking_status",
  "financial_status",
];

/** دمج الحقول المالية من قائمة السواقين أو سجل محلي في كائن السائق */
export function mergeDriverFinancialFields(target = {}, source = {}) {
  if (!source || typeof source !== "object") return { ...target };
  const out = { ...target };
  for (const key of DRIVER_FINANCIAL_KEYS) {
    const val = source[key];
    if (val != null && val !== "") out[key] = val;
  }
  return out;
}

/** استخراج رصيد محدّث من استجابة دفعة أو إسناد */
export function extractWalletBalanceFromResponse(json) {
  if (!json || typeof json !== "object") return null;
  const candidates = [
    json.wallet_balance,
    json.balance,
    json.driver?.wallet_balance,
    json.driver?.balance,
    json.data?.wallet_balance,
    json.data?.balance,
    json.data?.driver?.wallet_balance,
  ];
  for (const c of candidates) {
    const n = parseWalletBalance(c);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export function getDriverBankingData(driver) {
  const id = driver?.id != null ? String(driver.id) : "";
  const stored = id ? readStoredDrivers()[id] : null;
  // wallet_balance هو مصدر الـ API — لا تقدّم balance العام عليه
  const apiBalance =
    driver?.wallet_balance
    ?? driver?.bank_balance
    ?? driver?.balance
    ?? null;
  const apiStatus =
    driver?.banking_status ?? driver?.bank_status ?? driver?.financial_status ?? null;

  const hasStored = stored != null && stored.balance != null && stored.balance !== "";
  const hasApi = apiBalance != null && apiBalance !== "";

  if (hasStored || hasApi || apiStatus != null) {
    // التحديثات المحلية بعد إسناد/دفعة رصيد لها الأولوية على قائمة قديمة من الـ API
    const rawBalance = hasStored ? stored.balance : (hasApi ? apiBalance : 0);
    const parsed = parseWalletBalance(rawBalance);
    const statusHint = apiStatus != null && apiStatus !== "" ? apiStatus : stored?.bankingStatus;
    const balance = reconcileSignedBalance(
      Number.isFinite(parsed) ? parsed : 0,
      statusHint,
    );
    const bankingStatus = bankingStatusFromBalance(balance);
    return {
      balance,
      bankingStatus,
      isDebtor: isWalletBalanceDebtor(balance),
    };
  }

  return createMockBankingData();
}

export function saveDriverBankingData(driverId, data) {
  if (typeof window === "undefined" || driverId == null || driverId === "") return;
  const parsed = parseWalletBalance(data?.balance);
  const safeBalance = Number.isFinite(parsed) ? parsed : 0;
  const stored = readStoredDrivers();
  stored[String(driverId)] = { balance: safeBalance };
  writeStoredDrivers(stored);
}
