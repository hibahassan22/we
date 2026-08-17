/**
 * بيانات البنك المستلم — اختيار البنك من قائمة، وباقي الحقول للقراءة فقط.
 */
export default function BankReadOnlyFields({
  bank,
  banks = [],
  loading,
  inputClass,
  readOnlyInputClass,
  selectClass,
  disabled = false,
  onBankChange,
}) {
  const fieldClass =
    readOnlyInputClass || `${inputClass} bg-gray-50 text-gray-600 cursor-not-allowed`;
  const selectCls =
    selectClass
    || inputClass
    || "w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 text-right bg-white";

  if (loading) {
    return <p className="text-xs text-gray-400 text-right">جاري تحميل بيانات البنك...</p>;
  }

  const options = Array.isArray(banks) && banks.length
    ? banks
    : bank
      ? [bank]
      : [];

  if (!options.length) {
    return (
      <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 text-right">
        لا توجد بنوك — أضفها من إدارة النظام
      </p>
    );
  }

  const canSelect = typeof onBankChange === "function" && options.length > 0;
  const selectedId = bank?.id != null ? String(bank.id) : "";

  const accountName = bank?.account_name || "—";
  const iban = bank?.iban || bank?.account_number || bank?.bank_number || "—";

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <label className="text-xs text-gray-500 block text-right">اسم البنك</label>
        {canSelect ? (
          <select
            value={selectedId}
            onChange={(e) => {
              const next = options.find((b) => String(b.id) === String(e.target.value)) ?? null;
              onBankChange(next);
            }}
            disabled={disabled}
            className={`${selectCls} disabled:opacity-50`}
            dir="rtl"
          >
            <option value="" disabled>
              اختر البنك
            </option>
            {options.map((b) => {
              const name = b.bank_name || b.name || `بنك #${b.id}`;
              const owner = String(b.account_name ?? "").trim();
              return (
                <option key={b.id} value={String(b.id)}>
                  {owner ? `${name} — ${owner}` : name}
                </option>
              );
            })}
          </select>
        ) : (
          <input
            type="text"
            value={bank?.bank_name || bank?.name || "—"}
            readOnly
            className={fieldClass}
          />
        )}
      </div>

      <div className="space-y-1">
        <label className="text-xs text-gray-500 block text-right">اسم الحساب</label>
        <input type="text" value={accountName} readOnly className={fieldClass} />
      </div>

      <div className="space-y-1">
        <label className="text-xs text-gray-500 block text-right">الآيبان</label>
        <input type="text" value={iban} readOnly dir="ltr" className={fieldClass} />
      </div>
    </div>
  );
}
