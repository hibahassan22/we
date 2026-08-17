/**
 * قرار خطوة تسجيل الدخول بعد اكتشاف الأكونتات.
 * أكثر من أكونت → اختيار دائماً (حتى الأدمن / مدير خدمة العملاء).
 */
export function decideAccountLoginMode({ accounts = [], privilegedSkipAccount = false } = {}) {
  const list = Array.isArray(accounts) ? accounts : [];
  if (list.length > 1) {
    return { mode: "pick", accounts: list };
  }
  if (privilegedSkipAccount) {
    return { mode: "done", reason: "privileged" };
  }
  if (list.length === 1) {
    return { mode: "done", reason: "single_account", account: list[0] };
  }
  return { mode: "done", reason: "no_account" };
}
