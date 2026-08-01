import { useMemo, useState } from "react";
import { useGlobalSearch } from "../hooks/useGlobalSearch";
import ExportColumnsModal from "./ExportColumnsModal";
import { exportToExcel } from "../lib/exportExcel";
import DateRangeFilter, { filterByDateRange } from "./ui/DateRangeFilter";

const fmtMoney = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : "0";
};

/** بيانات تجريبية — تُستبدل لاحقاً بربط API */
const MOCK_ACCOUNT_REPORTS = [
  {
    accountId: "acc-1",
    accountName: "أكونت المبيعات الرئيسي",
    accountPhone: "0501234567",
    income: 186500,
    employees: [
      {
        id: "e1",
        name: "أحمد محمد",
        tripsCount: 42,
        tripsAmount: 84000,
        newTripsCount: 18,
        newTripsAmount: 36000,
        assignedCount: 38,
        assignedAmount: 76000,
        refundsCount: 3,
        refundsAmount: 4500,
        cancelledPercent: 12,
        completedPercent: 78,
      },
      {
        id: "e2",
        name: "سارة علي",
        tripsCount: 31,
        tripsAmount: 62000,
        newTripsCount: 12,
        newTripsAmount: 24000,
        assignedCount: 29,
        assignedAmount: 58000,
        refundsCount: 1,
        refundsAmount: 1200,
        cancelledPercent: 8,
        completedPercent: 85,
      },
      {
        id: "e3",
        name: "خالد حسن",
        tripsCount: 19,
        tripsAmount: 40500,
        newTripsCount: 8,
        newTripsAmount: 17000,
        assignedCount: 17,
        assignedAmount: 36000,
        refundsCount: 2,
        refundsAmount: 2800,
        cancelledPercent: 15,
        completedPercent: 70,
      },
    ],
  },
  {
    accountId: "acc-2",
    accountName: "أكونت الدعم",
    accountPhone: "0559876543",
    income: 74200,
    employees: [
      {
        id: "e4",
        name: "نورة عبدالله",
        tripsCount: 25,
        tripsAmount: 50000,
        newTripsCount: 10,
        newTripsAmount: 20000,
        assignedCount: 24,
        assignedAmount: 48000,
        refundsCount: 0,
        refundsAmount: 0,
        cancelledPercent: 5,
        completedPercent: 90,
      },
      {
        id: "e5",
        name: "يوسف إبراهيم",
        tripsCount: 14,
        tripsAmount: 24200,
        newTripsCount: 5,
        newTripsAmount: 8500,
        assignedCount: 12,
        assignedAmount: 21000,
        refundsCount: 4,
        refundsAmount: 5600,
        cancelledPercent: 22,
        completedPercent: 65,
      },
    ],
  },
  {
    accountId: "acc-3",
    accountName: "أكونت الرياض",
    accountPhone: "0533344556",
    income: 39800,
    employees: [
      {
        id: "e6",
        name: "hiba",
        tripsCount: 8,
        tripsAmount: 16800,
        newTripsCount: 3,
        newTripsAmount: 6300,
        assignedCount: 7,
        assignedAmount: 14700,
        refundsCount: 1,
        refundsAmount: 900,
        cancelledPercent: 10,
        completedPercent: 80,
      },
      {
        id: "e7",
        name: "لالا",
        tripsCount: 11,
        tripsAmount: 23000,
        newTripsCount: 4,
        newTripsAmount: 8400,
        assignedCount: 10,
        assignedAmount: 21000,
        refundsCount: 2,
        refundsAmount: 1800,
        cancelledPercent: 18,
        completedPercent: 72,
      },
    ],
  },
];

/** تعريف الأعمدة المتاحة للتصدير */
const EXPORT_COLUMNS = [
  { key: "accountName",      label: "اسم الأكونت",                group: "الأكونت" },
  { key: "accountPhone",     label: "هاتف الأكونت",               group: "الأكونت" },
  { key: "accountIncome",    label: "دخل الأكونت (ر.س)",          group: "الأكونت" },
  { key: "employeeName",     label: "اسم الموظف",                  group: "الموظف" },
  { key: "tripsCount",       label: "عدد الرحلات",                 group: "بيانات الرحلات" },
  { key: "tripsAmount",      label: "مبلغ الرحلات (ر.س)",         group: "بيانات الرحلات" },
  { key: "newTripsCount",    label: "عدد الرحلات الجديدة",         group: "بيانات الرحلات" },
  { key: "newTripsAmount",   label: "مبلغ الرحلات الجديدة (ر.س)", group: "بيانات الرحلات" },
  { key: "assignedCount",    label: "عدد الرحلات الفائتة",         group: "بيانات الرحلات" },
  { key: "assignedAmount",   label: "مبلغ الرحلات الفائتة (ر.س)", group: "بيانات الرحلات" },
  { key: "refundsCount",     label: "عدد الرحلات الملغية",         group: "بيانات الرحلات" },
  { key: "refundsAmount",    label: "مبلغ الإرجاعات (ر.س)",       group: "بيانات الرحلات" },
  { key: "cancelledPercent", label: "نسبة الملغي %",               group: "النسب" },
  { key: "completedPercent", label: "نسبة المكتمل %",              group: "النسب" },
];

const COL_LABEL_MAP = Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.key, c.label]));

function buildRows(accounts, keys) {
  const rows = [];
  for (const acc of accounts) {
    for (const emp of acc.employees) {
      const full = {
        accountName: acc.accountName,
        accountPhone: acc.accountPhone,
        accountIncome: acc.income,
        employeeName: emp.name,
        tripsCount: emp.tripsCount,
        tripsAmount: emp.tripsAmount,
        newTripsCount: emp.newTripsCount,
        newTripsAmount: emp.newTripsAmount,
        assignedCount: emp.assignedCount,
        assignedAmount: emp.assignedAmount,
        refundsCount: emp.refundsCount,
        refundsAmount: emp.refundsAmount,
        cancelledPercent: `${emp.cancelledPercent}%`,
        completedPercent: `${emp.completedPercent}%`,
      };
      const row = {};
      for (const k of keys) {
        row[COL_LABEL_MAP[k] ?? k] = full[k] ?? "";
      }
      rows.push(row);
    }
  }
  return rows;
}

function PercentCell({ value, tone = "neutral" }) {
  const toneCls =
    tone === "danger"
      ? "text-red-600 bg-red-50"
      : tone === "success"
        ? "text-green-700 bg-green-50"
        : "text-gray-700 bg-gray-50";

  return (
    <span className={`inline-flex items-center justify-center min-w-[3.25rem] px-2 py-1 rounded-lg text-xs font-bold ${toneCls}`}>
      {Number(value) || 0}%
    </span>
  );
}

const ACCOUNT_COL_LABELS = {
  employeeName:     "اسم الموظف",
  tripsCount:       "عدد الرحلات داخل الأكونت",
  tripsAmount:      "المبلغ",
  newTripsCount:    "عدد الرحلات الجديدة",
  newTripsAmount:   "المبلغ",
  assignedCount:    "عدد الرحلات الفائتة",
  assignedAmount:   "المبلغ",
  refundsCount:     "عدد الرحلات الملغية",
  refundsAmount:    "المبلغ",
  cancelledPercent: "نسبة الملغي على الكل",
  completedPercent: "نسبة اللي تم على الكل",
};

const ACCOUNT_COL_ORDER = [
  "employeeName",
  "tripsCount",
  "tripsAmount",
  "newTripsCount",
  "newTripsAmount",
  "assignedCount",
  "assignedAmount",
  "refundsCount",
  "refundsAmount",
  "cancelledPercent",
  "completedPercent",
];

function AccountReportTable({ account }) {
  const [hiddenCols, setHiddenCols] = useState(new Set());
  const toggleCol = (key) =>
    setHiddenCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // حساب الإجماليات
  const totals = account.employees.reduce(
    (acc, emp) => ({
      tripsCount:    acc.tripsCount    + emp.tripsCount,
      tripsAmount:   acc.tripsAmount   + emp.tripsAmount,
      newTripsCount: acc.newTripsCount + emp.newTripsCount,
      newTripsAmount:acc.newTripsAmount+ emp.newTripsAmount,
      assignedCount: acc.assignedCount + emp.assignedCount,
      assignedAmount:acc.assignedAmount+ emp.assignedAmount,
      refundsCount:  acc.refundsCount  + emp.refundsCount,
      refundsAmount: acc.refundsAmount + emp.refundsAmount,
    }),
    { tripsCount:0, tripsAmount:0, newTripsCount:0, newTripsAmount:0,
      assignedCount:0, assignedAmount:0, refundsCount:0, refundsAmount:0 }
  );

  // الصافي = الدخل - المرتجعات
  const netIncome    = account.income - totals.refundsAmount;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="text-right">
          <h3 className="text-sm font-bold text-gray-800">{account.accountName}</h3>
          <p className="text-xs text-gray-400 mt-0.5" dir="ltr">{account.accountPhone}</p>
          {/* ── الدخل / الصافي / المرتجع ── */}
          <div className="flex flex-wrap items-center gap-4 mt-2">
            <p className="text-sm font-bold text-[#9C6402]">
              الدخل:{" "}
              <span>{fmtMoney(account.income)}</span>{" "}
              <span className="text-xs font-normal text-gray-400">ر.س</span>
            </p>
            <p className="text-sm font-bold text-emerald-700">
              الصافي:{" "}
              <span>{fmtMoney(netIncome)}</span>{" "}
              <span className="text-xs font-normal text-gray-400">ر.س</span>
            </p>
            <p className="text-sm font-bold text-red-600">
              المرتجع:{" "}
              <span>{fmtMoney(totals.refundsAmount)}</span>{" "}
              <span className="text-xs font-normal text-gray-400">ر.س</span>
            </p>
          </div>
        </div>
        <span className="text-xs text-gray-500 bg-gray-50 border border-gray-100 rounded-full px-3 py-1 self-start sm:self-auto">
          {account.employees.length} موظف
        </span>
      </div>

      {/* Restore chips for hidden columns */}
      {hiddenCols.size > 0 && (
        <div className="flex flex-wrap gap-1 px-5 pb-2">
          {[...hiddenCols].map((colKey) => (
            <button key={colKey} onClick={() => toggleCol(colKey)} className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-amber-100 text-amber-700 hover:bg-amber-200 border border-amber-200">
              <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.293 12.707a1 1 0 001.414-1.414l-6-6a1 1 0 00-1.414 0l-6 6a1 1 0 001.414 1.414L10 7.414l6.293 5.293z" clipRule="evenodd"/></svg>
              {ACCOUNT_COL_LABELS[colKey] ?? colKey}
            </button>
          ))}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm text-right" style={{ borderCollapse: "collapse" }}>
          <colgroup>
            {ACCOUNT_COL_ORDER.map((colKey) => (
              <col key={colKey} style={hiddenCols.has(colKey) ? { visibility: "collapse" } : {}} />
            ))}
          </colgroup>
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              {ACCOUNT_COL_ORDER.map((colKey) => {
                if (hiddenCols.has(colKey)) return <th key={colKey} />;
                return (
                  <th key={colKey} className="px-4 py-3 text-xs font-semibold text-gray-500 whitespace-nowrap group">
                    <div className="flex items-center gap-1">
                      <span>{ACCOUNT_COL_LABELS[colKey]}</span>
                      <button onClick={() => toggleCol(colKey)} title={`إخفاء: ${ACCOUNT_COL_LABELS[colKey]}`} className="opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                        <svg className="w-3 h-3 text-gray-300 hover:text-red-400 transition-colors" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M3.707 7.293a1 1 0 00-1.414 1.414l6 6a1 1 0 001.414 0l6-6a1 1 0 00-1.414-1.414L10 12.586 3.707 7.293z" clipRule="evenodd"/>
                        </svg>
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {account.employees.map((emp) => (
              <tr key={emp.id} className="hover:bg-gray-50/60">
                <td className="px-4 py-3 font-medium text-gray-800 whitespace-nowrap">{emp.name}</td>
                <td className="px-4 py-3 text-gray-700 font-semibold whitespace-nowrap">{emp.tripsCount}</td>
                <td className="px-4 py-3 text-[#9C6402] font-medium whitespace-nowrap">
                  {fmtMoney(emp.tripsAmount)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
                </td>
                <td className="px-4 py-3 text-gray-700 font-semibold whitespace-nowrap">{emp.newTripsCount}</td>
                <td className="px-4 py-3 text-[#9C6402] font-medium whitespace-nowrap">
                  {fmtMoney(emp.newTripsAmount)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
                </td>
                <td className="px-4 py-3 text-gray-700 font-semibold whitespace-nowrap">{emp.assignedCount}</td>
                <td className="px-4 py-3 text-[#9C6402] font-medium whitespace-nowrap">
                  {fmtMoney(emp.assignedAmount)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
                </td>
                <td className="px-4 py-3 text-gray-700 font-semibold whitespace-nowrap">{emp.refundsCount}</td>
                <td className="px-4 py-3 text-[#9C6402] font-medium whitespace-nowrap">
                  {fmtMoney(emp.refundsAmount)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <PercentCell value={emp.cancelledPercent} tone="danger" />
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <PercentCell value={emp.completedPercent} tone="success" />
                </td>
              </tr>
            ))}
          </tbody>
          {/* ── صف الإجمالي ── */}
          <tfoot>
            <tr className="bg-amber-50/60 border-t-2 border-amber-200 font-bold">
              <td className="px-4 py-3 text-xs font-bold text-gray-700 whitespace-nowrap">الإجمالي</td>
              <td className="px-4 py-3 text-gray-800 whitespace-nowrap">{totals.tripsCount}</td>
              <td className="px-4 py-3 text-[#9C6402] whitespace-nowrap">
                {fmtMoney(totals.tripsAmount)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
              </td>
              <td className="px-4 py-3 text-gray-800 whitespace-nowrap">{totals.newTripsCount}</td>
              <td className="px-4 py-3 text-[#9C6402] whitespace-nowrap">
                {fmtMoney(totals.newTripsAmount)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
              </td>
              <td className="px-4 py-3 text-gray-800 whitespace-nowrap">{totals.assignedCount}</td>
              <td className="px-4 py-3 text-[#9C6402] whitespace-nowrap">
                {fmtMoney(totals.assignedAmount)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
              </td>
              <td className="px-4 py-3 text-gray-800 whitespace-nowrap">{totals.refundsCount}</td>
              <td className="px-4 py-3 text-red-600 whitespace-nowrap">
                {fmtMoney(totals.refundsAmount)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-gray-400 text-xs">—</td>
              <td className="px-4 py-3 whitespace-nowrap text-gray-400 text-xs">—</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  const { searchQuery } = useGlobalSearch();
  const [accountFilter, setAccountFilter] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [filterDateRange, setFilterDateRange] = useState("");

  const accounts = useMemo(() => {
    let list = MOCK_ACCOUNT_REPORTS;
    if (accountFilter) list = list.filter((a) => a.accountId === accountFilter);
    const term = searchQuery.trim().toLowerCase();
    if (term) {
      list = list
        .map((account) => {
          const accountMatch = account.accountName.toLowerCase().includes(term) || account.accountPhone.includes(term);
          const employees = accountMatch ? account.employees : account.employees.filter((e) => e.name.toLowerCase().includes(term));
          return { ...account, employees };
        })
        .filter((account) => account.employees.length > 0);
    }
    if (filterDateRange) {
      list = filterByDateRange(list, filterDateRange, (a) => a.created_at ?? a.createdAt);
    }
    return list;
  }, [searchQuery, accountFilter, filterDateRange]);

  const handleExport = (selectedKeys) => {
    const rows = buildRows(accounts, selectedKeys);
    exportToExcel(rows, "تقارير_الأكاونتات");
  };

  return (
    <div className="w-full space-y-5 pb-8" dir="rtl">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="text-right">
          <h1 className="text-xl font-bold text-gray-800">تقارير الأكاونتات</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            تقارير أداء الموظفين داخل الأكونتات — بيانات تجريبية مؤقتة إلى حين ربط الـ API
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <button
            onClick={() => setExportOpen(true)}
            className="flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#c9a84c] text-white text-sm font-semibold hover:bg-[#b8943e] transition-colors shadow-sm"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            تصدير Excel
          </button>
          <DateRangeFilter value={filterDateRange} onChange={setFilterDateRange} />
          <div className="relative w-full sm:w-64">
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="w-full h-10 border border-gray-200 rounded-xl px-4 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right appearance-none"
            >
              <option value="">كل الأكونتات</option>
              {MOCK_ACCOUNT_REPORTS.map((account) => (
                <option key={account.accountId} value={account.accountId}>
                  {account.accountName}
                </option>
              ))}
            </select>
            <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 py-16 text-center text-sm text-gray-400">
          لا توجد نتائج مطابقة
        </div>
      ) : (
        <div className="space-y-4">
          {accounts.map((account) => (
            <AccountReportTable key={account.accountId} account={account} />
          ))}
        </div>
      )}

      <ExportColumnsModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        columns={EXPORT_COLUMNS}
        onExport={handleExport}
        title="تصدير تقارير الأكاونتات"
      />
    </div>
  );
}
