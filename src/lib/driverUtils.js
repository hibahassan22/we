/** آيبان السائق — يفضّل iban ثم رقم الحساب كـ fallback قديم */
export function getDriverBankAccount(driver) {
  return String(driver?.iban || driver?.bank_account_number || driver?.account_number || "").trim();
}
