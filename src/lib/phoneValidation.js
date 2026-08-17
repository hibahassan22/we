/** رقم الأكونت (جوال سعودي) — 9 أرقام بعد +966 */
export const SAUDI_ACCOUNT_PHONE_LEN = 9;

/** إدخال رقم الأكونت — 9 أرقام تبدأ بـ 5 */
export function sanitizeAccountPhoneInput(value) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (digits.startsWith("966")) digits = digits.slice(3);
  if (digits.length > 0 && digits[0] !== "5") {
    const idx = digits.indexOf("5");
    digits = idx >= 0 ? digits.slice(idx) : "";
  }
  return digits.slice(0, SAUDI_ACCOUNT_PHONE_LEN);
}

/** تحقق: 9 أرقام تبدأ بـ 5 — للأكونت */
export function validateAccountPhone(phone) {
  const digits = sanitizeAccountPhoneInput(phone);

  if (!digits) {
    return { valid: false, message: "رقم الأكونت مطلوب" };
  }

  if (!digits.startsWith("5")) {
    return { valid: false, message: "رقم الجوال يجب أن يبدأ بـ 5" };
  }

  if (digits.length !== SAUDI_ACCOUNT_PHONE_LEN) {
    return {
      valid: false,
      message: `رقم الأكونت يجب أن يكون ${SAUDI_ACCOUNT_PHONE_LEN} أرقام`,
    };
  }

  return { valid: true, normalized: `0${digits}` };
}

/** يحوّل رقم API إلى 9 أرقام للعرض في الحقل */
export function normalizeAccountPhoneForInput(phone) {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("966")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return sanitizeAccountPhoneInput(digits);
}

/** طول جوال سعودي بعد +966 / بدون صفر (5xxxxxxxx) */
export const SAUDI_MOBILE_LEN = 9;
/** طول محلي مع صفر (05xxxxxxxx) — صيغة التخزين */
export const SAUDI_PHONE_LOCAL_LEN = 10;
/** @deprecated استخدم SAUDI_MOBILE_LEN للإدخال و SAUDI_PHONE_LOCAL_LEN للتخزين */
export const SAUDI_PHONE_MAX_LEN = SAUDI_MOBILE_LEN;

/** حدود رقم الهاتف العام (موظفين — أي دولة) */
export const USER_PHONE_MIN_LEN = 6;
export const USER_PHONE_MAX_LEN = 15;

/** يبقي أرقاماً فقط ويحدّ الطول (صيغة محلية مع/بدون صفر) */
export function sanitizePhoneInput(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.slice(0, SAUDI_PHONE_LOCAL_LEN);
}

/** إدخال هاتف عام — أرقام مع + اختياري في البداية */
export function sanitizeUserPhoneInput(value) {
  const raw = String(value ?? "").trim();
  const hasPlus = raw.startsWith("+");
  const digits = raw.replace(/\D/g, "").slice(0, USER_PHONE_MAX_LEN);
  if (!digits) return hasPlus ? "+" : "";
  return hasPlus ? `+${digits}` : digits;
}

/** تحقق من رقم هاتف عام (أي دولة) */
export function validateUserPhone(phone) {
  const raw = String(phone ?? "").trim();
  const digits = raw.replace(/\D/g, "");

  if (!digits) {
    return { valid: false, message: "رقم الهاتف مطلوب" };
  }

  if (digits.length < USER_PHONE_MIN_LEN) {
    return { valid: false, message: `رقم الهاتف يجب أن يكون ${USER_PHONE_MIN_LEN} أرقام على الأقل` };
  }

  if (digits.length > USER_PHONE_MAX_LEN) {
    return { valid: false, message: `رقم الهاتف يجب ألا يتجاوز ${USER_PHONE_MAX_LEN} رقماً` };
  }

  const normalized = raw.startsWith("+") ? `+${digits}` : digits;
  return { valid: true, normalized };
}

/**
 * تحقق من رقم جوال سعودي:
 * - 9 أرقام تبدأ بـ 5 (بعد +966)
 * - أو 10 أرقام محلية تبدأ بـ 05 (تخزين)
 */
export function validatePhone(phone) {
  const digits = sanitizePhoneInput(phone);

  if (!digits) {
    return { valid: false, message: "رقم الهاتف مطلوب" };
  }

  if (digits.length < SAUDI_MOBILE_LEN) {
    return { valid: false, message: "رقم الهاتف قصير جداً" };
  }

  if (digits.length === SAUDI_PHONE_LOCAL_LEN) {
    if (!digits.startsWith("05")) {
      return { valid: false, message: "الرقم المحلي يجب أن يبدأ بـ 05" };
    }
    return { valid: true, normalized: digits };
  }

  if (digits.length === SAUDI_MOBILE_LEN) {
    if (!digits.startsWith("5")) {
      return { valid: false, message: "رقم الجوال يجب أن يبدأ بـ 5" };
    }
    return { valid: true, normalized: `0${digits}` };
  }

  return {
    valid: false,
    message: `رقم الهاتف يجب أن يكون ${SAUDI_MOBILE_LEN} أرقام`,
  };
}

/** تحقق صارم: 10 أرقام محلية تبدأ بـ 05 */
export function validatePhoneTenDigits(phone) {
  const digits = sanitizePhoneInput(phone);

  if (!digits) {
    return { valid: false, message: "رقم الهاتف مطلوب" };
  }

  if (digits.length !== SAUDI_PHONE_LOCAL_LEN) {
    return { valid: false, message: `رقم الهاتف يجب أن يكون ${SAUDI_PHONE_LOCAL_LEN} أرقام` };
  }

  if (!digits.startsWith("05")) {
    return { valid: false, message: "الرقم يجب أن يبدأ بـ 05" };
  }

  return { valid: true, normalized: digits };
}

/** يحوّل رقم API (+966…) إلى صيغة محلية 05xxxxxxxx */
export function normalizeSaudiPhoneFromApi(phone) {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("966")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  digits = digits.slice(0, SAUDI_MOBILE_LEN);
  if (digits.length === SAUDI_MOBILE_LEN && digits.startsWith("5")) digits = `0${digits}`;
  return sanitizePhoneInput(digits);
}

/** إدخال جوال: 9 أرقام تبدأ بـ 5 بدون صفر (مع +966) */
export function sanitizePhoneInputFiveStart(value) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (digits.startsWith("966")) digits = digits.slice(3);
  if (digits.length > 0 && digits[0] !== "5") {
    const idx = digits.indexOf("5");
    digits = idx >= 0 ? digits.slice(idx) : "";
  }
  return digits.slice(0, SAUDI_MOBILE_LEN);
}

/** تحقق: 9 أرقام تبدأ بـ 5 — الرقم الأول ليس صفراً */
export function validatePhoneTenDigitsFiveStart(phone) {
  const digits = sanitizePhoneInputFiveStart(phone);

  if (!digits) {
    return { valid: false, message: "رقم الهاتف مطلوب" };
  }

  if (!digits.startsWith("5")) {
    return { valid: false, message: "رقم الجوال يجب أن يبدأ بـ 5" };
  }

  if (digits.length !== SAUDI_MOBILE_LEN) {
    return { valid: false, message: `رقم الهاتف يجب أن يكون ${SAUDI_MOBILE_LEN} أرقام` };
  }

  return { valid: true, normalized: `0${digits}` };
}

/** يحوّل رقم API إلى صيغة العرض (9 أرقام تبدأ بـ 5 بدون صفر) */
export function normalizeSaudiPhoneForInputFiveStart(phone) {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("966")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return sanitizePhoneInputFiveStart(digits);
}

/**
 * أرقام للبحث في القوائم — يشيل المسافات و+ و00 وكود 966 والصفر المحلي
 * عشان +9665xxxxxxxx و 9665… و 05… و 5… يتطابقوا.
 */
export function phoneDigitsForSearch(value) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("966")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

/** هل رقم البحث يطابق رقم مخزّن (جزئياً أو بالكامل بعد تطبيع الكود) */
export function phonesMatchSearch(storedPhone, query) {
  const q = phoneDigitsForSearch(query);
  if (!q) return false;
  const p = phoneDigitsForSearch(storedPhone);
  if (!p) return false;
  return p.includes(q) || q.includes(p);
}

/** يحوّل رقم الهاتف لصيغة API (أرقام فقط مع كود الدولة — مثل 966501234567) */
export function normalizePhoneForOtp(phone) {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (!digits) return "";

  if (digits.startsWith("05") && digits.length === SAUDI_PHONE_LOCAL_LEN) {
    return `966${digits.slice(1)}`;
  }
  if (digits.startsWith("5") && digits.length === SAUDI_MOBILE_LEN) {
    return `966${digits}`;
  }
  if (digits.startsWith("0") && digits.length > SAUDI_PHONE_LOCAL_LEN) {
    return digits.slice(1);
  }
  return digits;
}

/** إخفاء جزء من الرقم للعرض */
export function maskPhone(phone) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length < 4) return digits;
  return `••••${digits.slice(-4)}`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export function validateEmail(email) {
  try {
    const value = String(email ?? "").trim();
    if (!value) return { valid: false, message: "البريد الإلكتروني مطلوب" };
    if (!EMAIL_RE.test(value)) {
      return { valid: false, message: "أدخل بريداً إلكترونياً صحيحاً" };
    }
    return { valid: true, normalized: value.toLowerCase() };
  } catch {
    return { valid: false, message: "أدخل بريداً إلكترونياً صحيحاً" };
  }
}

export const SAUDI_IBAN_DIGITS = 22;

export function sanitizeIbanInput(value) {
  return String(value ?? "").replace(/\D/g, "").slice(0, SAUDI_IBAN_DIGITS);
}

export function validateSaudiIban(iban) {
  const digits = sanitizeIbanInput(iban);
  if (!digits) return { valid: false, message: "رقم الآيبان مطلوب" };
  if (digits.length !== SAUDI_IBAN_DIGITS) {
    return { valid: false, message: `الآيبان يجب أن يكون ${SAUDI_IBAN_DIGITS} رقماً` };
  }
  return { valid: true, normalized: `SA${digits}`, digits };
}
