/**
 * DateRangeFilter
 * Props:
 *  - value: string  — الخيار المحدد حالياً
 *  - onChange: (value: string) => void
 *  - className: string (اختياري)
 */

const OPTIONS = [
  { value: "",            label: "كل الوقت" },
  { value: "today",       label: "اليوم" },
  { value: "yesterday",   label: "الأمس" },
  { value: "last5",       label: "آخر 5 أيام" },
  { value: "week",        label: "هذا الأسبوع" },
  { value: "month",       label: "هذا الشهر" },
  { value: "lastMonth",   label: "الشهر الماضي" },
];

export default function DateRangeFilter({ value, onChange, className = "" }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label className="text-xs text-gray-500 font-semibold">الفترة الزمنية</label>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full h-9 border border-gray-200 rounded-xl pr-3 pl-8 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right appearance-none text-gray-700 min-w-[140px]"
        >
          {OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </div>
    </div>
  );
}

/** حساب نطاق التاريخ من الخيار المحدد */
export function getDateRange(option) {
  const now = new Date();
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const endOfDay   = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  switch (option) {
    case "today": {
      return { from: startOfDay(now), to: endOfDay(now) };
    }
    case "yesterday": {
      const y = new Date(now); y.setDate(y.getDate() - 1);
      return { from: startOfDay(y), to: endOfDay(y) };
    }
    case "last5": {
      const d = new Date(now); d.setDate(d.getDate() - 4);
      return { from: startOfDay(d), to: endOfDay(now) };
    }
    case "week": {
      const d = new Date(now); d.setDate(d.getDate() - 6);
      return { from: startOfDay(d), to: endOfDay(now) };
    }
    case "month": {
      return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: endOfDay(now) };
    }
    case "lastMonth": {
      const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const to   = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      return { from, to };
    }
    default:
      return null; // كل الوقت
  }
}

/** فلترة مصفوفة بناءً على حقل تاريخ */
export function filterByDateRange(list, option, getDate) {
  const range = getDateRange(option);
  if (!range) return list;
  return list.filter((item) => {
    const raw = getDate(item);
    if (!raw) return false;
    const d = new Date(String(raw).replace(" ", "T"));
    if (Number.isNaN(d.getTime())) return false;
    return d >= range.from && d <= range.to;
  });
}
