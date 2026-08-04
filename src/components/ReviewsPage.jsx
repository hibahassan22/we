import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useGlobalSearch } from "../hooks/useGlobalSearch";
import ExportColumnsModal from "./ExportColumnsModal";
import ColVisibilityToggle from "./ui/ColVisibilityToggle";
import DateRangeFilter, { filterByDateRange } from "./ui/DateRangeFilter";
import { exportToExcel } from "../lib/exportExcel";
import { fetchPaymentsReport } from "../services/paymentsReportService.js";

const fmtMoney = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : "0";
};

const ALL_COLUMNS = [
  { key: "tripId", label: "الرحلة" },
  { key: "driverName", label: "السواق" },
  { key: "driverPhone", label: "رقم السواق" },
  { key: "customerName", label: "العميل" },
  { key: "customerPhone", label: "رقم العميل" },
  { key: "employeeName", label: "الموظف (من نفّذ)" },
  { key: "account", label: "أكونت الموظف" },
  { key: "dueDate", label: "تاريخ الاستحقاق" },
  { key: "commission", label: "العمولة" },
  { key: "paid", label: "المدفوع" },
  { key: "remaining", label: "المتبقي" },
];

const EXPORT_COLUMNS = ALL_COLUMNS.map((c) => ({
  ...c,
  label: c.key === "commission" ? "العمولة (ر.س)"
    : c.key === "paid" ? "المدفوع (ر.س)"
      : c.key === "remaining" ? "المتبقي (ر.س)"
        : c.label,
}));

const COL_LABEL_MAP_REV = Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.key, c.label]));

const fmtDueDate = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("ar-SA", { year: "numeric", month: "short", day: "numeric" });
};

export default function ReviewsPage() {
  const { searchQuery } = useGlobalSearch();
  const [exportOpen, setExportOpen] = useState(false);
  const [hiddenCols, setHiddenCols] = useState(new Set());
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const toggleCol = (key) => setHiddenCols((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  const [filterEmployee, setFilterEmployee] = useState("");
  const [filterAccount, setFilterAccount] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [filterDateRange, setFilterDateRange] = useState("");

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const list = await fetchPaymentsReport();
      setReviews(list);
    } catch (err) {
      setReviews([]);
      setError(err.message || "تعذر تحميل المراجعات");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const employeeOptions = useMemo(
    () => [...new Set(reviews.map((r) => r.employeeName).filter(Boolean))].sort(),
    [reviews],
  );
  const accountOptions = useMemo(
    () => [...new Set(reviews.map((r) => r.account).filter(Boolean))].sort(),
    [reviews],
  );

  const rows = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    let list = reviews.filter((r) => {
      if (term) {
        const matches =
          String(r.tripId).includes(term)
          || r.tripLabel.toLowerCase().includes(term)
          || r.driverName.toLowerCase().includes(term)
          || r.driverPhone.includes(term)
          || r.customerName.toLowerCase().includes(term)
          || r.customerPhone.includes(term)
          || String(r.employeeName || "").toLowerCase().includes(term)
          || String(r.account || "").toLowerCase().includes(term);
        if (!matches) return false;
      }
      if (filterEmployee && r.employeeName !== filterEmployee) return false;
      if (filterAccount && r.account !== filterAccount) return false;
      if (filterDate && r.dueDate && r.dueDate !== filterDate) return false;
      return true;
    });
    list = filterByDateRange(list, filterDateRange, (r) => r.dueDate);
    return list;
  }, [reviews, searchQuery, filterEmployee, filterAccount, filterDate, filterDateRange]);

  const hasActiveFilters = filterEmployee || filterAccount || filterDate || filterDateRange;
  const clearFilters = () => {
    setFilterEmployee("");
    setFilterAccount("");
    setFilterDate("");
    setFilterDateRange("");
  };

  const visibleCols = ALL_COLUMNS.filter((c) => !hiddenCols.has(c.key));

  const handleExport = (keys) => {
    const exportRows = rows.map((r) => {
      const row = {};
      for (const k of keys) row[COL_LABEL_MAP_REV[k] ?? k] = r[k] ?? "";
      return row;
    });
    exportToExcel(exportRows, "المراجعات");
  };

  return (
    <div className="w-full space-y-5 pb-8" dir="rtl">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 flex items-center justify-between gap-3">
        <div className="text-right">
          <h1 className="text-xl font-bold text-gray-800">المراجعات</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            تقرير المدفوعات — الموظف والأكونت هما من نفّذ الإجراء على الرحلة
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadReviews}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            تحديث
          </button>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            disabled={rows.length === 0}
            className="flex items-center gap-1.5 px-4 py-2 bg-[#c9a84c] hover:bg-[#b8973d] rounded-xl text-sm font-bold text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            تصدير Excel
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm px-5 py-4">
        <div className="flex flex-wrap items-end gap-4">
          <DateRangeFilter value={filterDateRange} onChange={setFilterDateRange} />

          <div className="flex flex-col gap-1.5 min-w-[160px] flex-1">
            <label className="text-xs text-gray-500 font-semibold">الموظف (من نفّذ)</label>
            <div className="relative">
              <select value={filterEmployee} onChange={(e) => setFilterEmployee(e.target.value)}
                className="w-full h-10 border border-gray-200 rounded-xl pr-3 pl-8 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right appearance-none text-gray-700">
                <option value="">الكل</option>
                {employeeOptions.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
              <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 min-w-[160px] flex-1">
            <label className="text-xs text-gray-500 font-semibold">أكونت الموظف</label>
            <div className="relative">
              <select value={filterAccount} onChange={(e) => setFilterAccount(e.target.value)}
                className="w-full h-10 border border-gray-200 rounded-xl pr-3 pl-8 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right appearance-none text-gray-700">
                <option value="">الكل</option>
                {accountOptions.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
              <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 min-w-[160px]">
            <label className="text-xs text-gray-500 font-semibold">تاريخ الاستحقاق</label>
            <div className="relative cursor-pointer" onClick={(e) => {
              const inp = e.currentTarget.querySelector("input");
              try { inp?.showPicker?.(); } catch { /* ignore */ }
              inp?.focus();
            }}>
              <input type="date" value={filterDate} onChange={(e) => setFilterDate(e.target.value)}
                className="w-full h-10 border border-gray-200 rounded-xl px-3 text-sm focus:border-[#c9a84c] focus:outline-none bg-white cursor-pointer text-gray-700" />
            </div>
          </div>

          {hasActiveFilters && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-transparent select-none">.</label>
              <button type="button" onClick={clearFilters}
                className="h-10 px-4 rounded-xl border border-red-200 text-red-500 text-xs font-bold hover:bg-red-50 transition-colors whitespace-nowrap">
                مسح الفلاتر
              </button>
            </div>
          )}
        </div>

        {hasActiveFilters && (
          <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-gray-100">
            {filterEmployee && (
              <span className="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-200 text-[#9C6402] text-xs font-semibold rounded-full px-3 py-1">
                موظف: {filterEmployee}
                <button type="button" onClick={() => setFilterEmployee("")} className="hover:text-red-500 font-bold leading-none">×</button>
              </span>
            )}
            {filterAccount && (
              <span className="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-200 text-[#9C6402] text-xs font-semibold rounded-full px-3 py-1">
                أكونت: {filterAccount}
                <button type="button" onClick={() => setFilterAccount("")} className="hover:text-red-500 font-bold leading-none">×</button>
              </span>
            )}
            {filterDate && (
              <span className="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-200 text-[#9C6402] text-xs font-semibold rounded-full px-3 py-1">
                تاريخ: {new Date(filterDate).toLocaleDateString("ar-SA", { year: "numeric", month: "short", day: "numeric" })}
                <button type="button" onClick={() => setFilterDate("")} className="hover:text-red-500 font-bold leading-none">×</button>
              </span>
            )}
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-gray-800">سجل المراجعات</h3>
          <div className="flex items-center gap-2">
            <ColVisibilityToggle
              columns={ALL_COLUMNS}
              hidden={hiddenCols}
              onToggle={toggleCol}
            />
            <span className="text-xs text-gray-500 bg-gray-50 border border-gray-100 rounded-full px-3 py-1">
              {rows.length} مراجعة
            </span>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <div className="w-8 h-8 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div className="text-center py-12 px-4">
            <p className="text-sm text-red-600 mb-3">{error}</p>
            <button type="button" onClick={loadReviews} className="text-sm text-[#c9a84c] font-bold hover:underline">
              إعادة المحاولة
            </button>
          </div>
        ) : rows.length === 0 ? (
          <p className="text-center text-gray-400 text-sm py-16">لا توجد نتائج مطابقة</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right min-w-0">
              <thead>
                <tr className="bg-[#f9f6f0] border-b border-gray-100">
                  {visibleCols.map((col) => (
                    <th key={col.key} className="px-4 py-3 text-xs font-semibold text-gray-500 whitespace-nowrap">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50/60 transition-colors">
                    {visibleCols.map((col) => {
                      if (col.key === "tripId") return (
                        <td key="tripId" className="px-4 py-3 whitespace-nowrap">
                          {row.tripId ? (
                            <Link to={`/trips/${row.tripId}`} className="font-medium text-[#c9a84c] hover:underline">
                              #{row.tripId}
                            </Link>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                          <p className="text-[11px] text-gray-400 mt-0.5">{row.tripLabel}</p>
                        </td>
                      );
                      if (col.key === "driverName") return (
                        <td key="driverName" className="px-4 py-3 text-gray-800 font-medium whitespace-nowrap">{row.driverName}</td>
                      );
                      if (col.key === "driverPhone") return (
                        <td key="driverPhone" className="px-4 py-3 text-gray-500 whitespace-nowrap" dir="ltr">{row.driverPhone || "—"}</td>
                      );
                      if (col.key === "customerName") return (
                        <td key="customerName" className="px-4 py-3 text-gray-800 whitespace-nowrap">{row.customerName}</td>
                      );
                      if (col.key === "customerPhone") return (
                        <td key="customerPhone" className="px-4 py-3 text-gray-500 whitespace-nowrap" dir="ltr">{row.customerPhone || "—"}</td>
                      );
                      if (col.key === "employeeName") return (
                        <td key="employeeName" className="px-4 py-3 text-gray-800 whitespace-nowrap">{row.employeeName || "—"}</td>
                      );
                      if (col.key === "account") return (
                        <td key="account" className="px-4 py-3 text-gray-700 whitespace-nowrap">{row.account || "—"}</td>
                      );
                      if (col.key === "dueDate") return (
                        <td key="dueDate" className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtDueDate(row.dueDate)}</td>
                      );
                      if (col.key === "commission") return (
                        <td key="commission" className="px-4 py-3 text-[#9C6402] font-medium whitespace-nowrap">
                          {fmtMoney(row.commission)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
                        </td>
                      );
                      if (col.key === "paid") return (
                        <td key="paid" className="px-4 py-3 text-gray-700 font-medium whitespace-nowrap">
                          {fmtMoney(row.paid)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
                        </td>
                      );
                      if (col.key === "remaining") return (
                        <td key="remaining" className="px-4 py-3 whitespace-nowrap">
                          <span className={`font-bold ${row.remaining > 0 ? "text-red-600" : "text-green-700"}`}>
                            {fmtMoney(row.remaining)}
                          </span>
                          <span className="text-gray-400 text-[11px] font-normal mr-1">ر.س</span>
                        </td>
                      );
                      return null;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ExportColumnsModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        columns={EXPORT_COLUMNS}
        onExport={handleExport}
        title="تصدير المراجعات"
      />
    </div>
  );
}
