const STORAGE_KEY = "drivo_sale_passwords";

function readMap() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeMap(map) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map ?? {}));
  } catch {
    /* ignore */
  }
}

/** حفظ كلمة المرور محلياً بعد الإنشاء/التعديل */
export function rememberSalePassword(saleId, password) {
  const id = String(saleId ?? "").trim();
  const pass = String(password ?? "").trim();
  if (!id || !pass) return;
  const map = readMap();
  map[id] = pass;
  writeMap(map);
}

export function forgetSalePassword(saleId) {
  const id = String(saleId ?? "").trim();
  if (!id) return;
  const map = readMap();
  delete map[id];
  writeMap(map);
}

export function getRememberedSalePassword(saleId) {
  const id = String(saleId ?? "").trim();
  if (!id) return "";
  return String(readMap()[id] ?? "").trim();
}

/** استخراج كلمة المرور من الـ API أو من التخزين المحلي */
export function extractSalePassword(saleOrId) {
  if (saleOrId == null || saleOrId === "") return "";
  if (typeof saleOrId === "string" || typeof saleOrId === "number") {
    return getRememberedSalePassword(saleOrId);
  }
  const fromApi = String(
    saleOrId.password
    ?? saleOrId.plain_password
    ?? saleOrId.password_plain
    ?? "",
  ).trim();
  if (fromApi) return fromApi;
  return getRememberedSalePassword(saleOrId.id ?? saleOrId.uid);
}
