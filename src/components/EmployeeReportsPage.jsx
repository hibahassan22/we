import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useGlobalSearch } from "../hooks/useGlobalSearch";
import {
  MOCK_EMPLOYEE_REPORTS,
  emptyScope,
  sumScope,
} from "../lib/employeeReportsData.js";
import ExportColumnsModal from "./ExportColumnsModal";
import ColVisibilityToggle from "./ui/ColVisibilityToggle";
import { exportToExcel } from "../lib/exportExcel";
import DateRangeFilter, { filterByDateRange } from "./ui/DateRangeFilter";

const fmtMoney = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : "0";
};

const METRIC_HEADERS = [
  "عدد الرحلات",
  "المبلغ",
  "عدد الرحلات الجديدة",
  "المبلغ",
  "عدد الرحلات الفائتة",
  "المبلغ",
  "عدد الرحلات الملغية",
  "مبلغ الإرجاعات",
  "نسبة الملغي",
  "نسبة المكتمل",
];

const SCOPE_COLS = METRIC_HEADERS.length;

/** أعمدة التصدير */
const EXPORT_COLUMNS = [
  { key: "name",                   label: "اسم الموظف",                       group: "بيانات الموظف" },
  { key: "phone",                  label: "الهاتف",                           group: "بيانات الموظف" },
  { key: "role",                   label: "الدور",                            group: "بيانات الموظف" },
  { key: "accountName",            label: "اسم الأكونت",                      group: "بيانات الموظف" },
  { key: "in_tripsCount",          label: "داخل — عدد الرحلات",              group: "داخل الأكونت" },
  { key: "in_tripsAmount",         label: "داخل — مبلغ الرحلات (ر.س)",      group: "داخل الأكونت" },
  { key: "in_newTripsCount",       label: "داخل — عدد الجديدة",              group: "داخل الأكونت" },
  { key: "in_newTripsAmount",      label: "داخل — مبلغ الجديدة (ر.س)",      group: "داخل الأكونت" },
  { key: "in_assignedCount",       label: "داخل — عدد الفائتة",              group: "داخل الأكونت" },
  { key: "in_assignedAmount",      label: "داخل — مبلغ الفائتة (ر.س)",      group: "داخل الأكونت" },
  { key: "in_refundsCount",        label: "داخل — عدد الملغية",              group: "داخل الأكونت" },
  { key: "in_refundsAmount",       label: "داخل — مبلغ الإرجاعات (ر.س)",   group: "داخل الأكونت" },
  { key: "in_cancelledPercent",    label: "داخل — نسبة الملغي %",            group: "داخل الأكونت" },
  { key: "in_completedPercent",    label: "داخل — نسبة المكتمل %",           group: "داخل الأكونت" },
  { key: "out_tripsCount",         label: "خارج — عدد الرحلات",              group: "خارج الأكونت" },
  { key: "out_tripsAmount",        label: "خارج — مبلغ الرحلات (ر.س)",      group: "خارج الأكونت" },
  { key: "out_newTripsCount",      label: "خارج — عدد الجديدة",              group: "خارج الأكونت" },
  { key: "out_newTripsAmount",     label: "خارج — مبلغ الجديدة (ر.س)",      group: "خارج الأكونت" },
  { key: "out_assignedCount",      label: "خارج — عدد الفائتة",              group: "خارج الأكونت" },
  { key: "out_assignedAmount",     label: "خارج — مبلغ الفائتة (ر.س)",      group: "خارج الأكونت" },
  { key: "out_refundsCount",       label: "خارج — عدد الملغية",              group: "خارج الأكونت" },
  { key: "out_refundsAmount",      label: "خارج — مبلغ الإرجاعات (ر.س)",   group: "خارج الأكونت" },
  { key: "out_cancelledPercent",   label: "خارج — نسبة الملغي %",            group: "خارج الأكونت" },
  { key: "out_completedPercent",   label: "خارج — نسبة المكتمل %",           group: "خارج الأكونت" },
];

// خريطة من export key إلى colId (inside/outside-metric)
const EXPORT_KEY_TO_COL = {
  in_tripsCount:       "inside-tripsCount",
  in_tripsAmount:      "inside-tripsAmount",
  in_newTripsCount:    "inside-newTripsCount",
  in_newTripsAmount:   "inside-newTripsAmount",
  in_assignedCount:    "inside-assignedCount",
  in_assignedAmount:   "inside-assignedAmount",
  in_refundsCount:     "inside-refundsCount",
  in_refundsAmount:    "inside-refundsAmount",
  in_cancelledPercent: "inside-cancelledPercent",
  in_completedPercent: "inside-completedPercent",
  out_tripsCount:       "outside-tripsCount",
  out_tripsAmount:      "outside-tripsAmount",
  out_newTripsCount:    "outside-newTripsCount",
  out_newTripsAmount:   "outside-newTripsAmount",
  out_assignedCount:    "outside-assignedCount",
  out_assignedAmount:   "outside-assignedAmount",
  out_refundsCount:     "outside-refundsCount",
  out_refundsAmount:    "outside-refundsAmount",
  out_cancelledPercent: "outside-cancelledPercent",
  out_completedPercent: "outside-completedPercent",
};

const COL_LABEL_MAP = Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.key, c.label]));

function buildEmployeeRows(employees, keys, hiddenCols = new Set()) {
  // استبعاد الأعمدة المخفية من التصدير
  const visibleKeys = keys.filter((k) => {
    const colId = EXPORT_KEY_TO_COL[k];
    return !colId || !hiddenCols.has(colId);
  });
  return employees.map((emp) => {
    const full = {
      name: emp.name,
      phone: emp.phone,
      role: emp.role,
      accountName: emp.accountName ?? "",
      in_tripsCount: emp.inside?.tripsCount ?? 0,
      in_tripsAmount: emp.inside?.tripsAmount ?? 0,
      in_newTripsCount: emp.inside?.newTripsCount ?? 0,
      in_newTripsAmount: emp.inside?.newTripsAmount ?? 0,
      in_assignedCount: emp.inside?.assignedCount ?? 0,
      in_assignedAmount: emp.inside?.assignedAmount ?? 0,
      in_refundsCount: emp.inside?.refundsCount ?? 0,
      in_refundsAmount: emp.inside?.refundsAmount ?? 0,
      in_cancelledPercent: `${emp.inside?.cancelledPercent ?? 0}%`,
      in_completedPercent: `${emp.inside?.completedPercent ?? 0}%`,
      out_tripsCount: emp.outside?.tripsCount ?? 0,
      out_tripsAmount: emp.outside?.tripsAmount ?? 0,
      out_newTripsCount: emp.outside?.newTripsCount ?? 0,
      out_newTripsAmount: emp.outside?.newTripsAmount ?? 0,
      out_assignedCount: emp.outside?.assignedCount ?? 0,
      out_assignedAmount: emp.outside?.assignedAmount ?? 0,
      out_refundsCount: emp.outside?.refundsCount ?? 0,
      out_refundsAmount: emp.outside?.refundsAmount ?? 0,
      out_cancelledPercent: `${emp.outside?.cancelledPercent ?? 0}%`,
      out_completedPercent: `${emp.outside?.completedPercent ?? 0}%`,
    };
    const row = {};
    for (const k of visibleKeys) {
      row[COL_LABEL_MAP[k] ?? k] = full[k] ?? "";
    }
    return row;
  });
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

function ScopeCells({ scope, edge = "none", scopeKey }) {
  const s = scope || emptyScope();
  const edgeCls = edge === "end" ? "border-l-[3px] border-l-[#c9a84c]/70" : "";

  const cells = [
    { key: "tripsCount",       val: s.tripsCount },
    { key: "tripsAmount",      val: { money: s.tripsAmount } },
    { key: "newTripsCount",    val: s.newTripsCount },
    { key: "newTripsAmount",   val: { money: s.newTripsAmount } },
    { key: "assignedCount",    val: s.assignedCount },
    { key: "assignedAmount",   val: { money: s.assignedAmount } },
    { key: "refundsCount",     val: s.refundsCount },
    { key: "refundsAmount",    val: { money: s.refundsAmount } },
    { key: "cancelledPercent", val: { percent: s.cancelledPercent, tone: "danger" } },
    { key: "completedPercent", val: { percent: s.completedPercent, tone: "success" } },
  ];

  return (
    <>
      {cells.map(({ key, val }, i) => {
        const isLast = i === cells.length - 1;
        const sep = edge === "end" && isLast ? edgeCls : "";

        if (val && typeof val === "object" && "money" in val) {
          return (
            <td key={key} className={`px-4 py-3 text-[#9C6402] font-medium whitespace-nowrap ${sep}`}>
              {fmtMoney(val.money)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
            </td>
          );
        }
        if (val && typeof val === "object" && "percent" in val) {
          return (
            <td key={key} className={`px-4 py-3 whitespace-nowrap ${sep}`}>
              <PercentCell value={val.percent} tone={val.tone} />
            </td>
          );
        }
        return (
          <td key={key} className={`px-4 py-3 text-gray-700 font-semibold whitespace-nowrap ${sep}`}>
            {val}
          </td>
        );
      })}
    </>
  );
}

function ScopeTotals({ totals, edge = "none" }) {
  const edgeCls = edge === "end" ? "border-l-[3px] border-l-[#c9a84c]/70" : "";

  const cells = [
    { key: "tripsCount",       val: totals.tripsCount },
    { key: "tripsAmount",      val: { money: totals.tripsAmount } },
    { key: "newTripsCount",    val: totals.newTripsCount },
    { key: "newTripsAmount",   val: { money: totals.newTripsAmount } },
    { key: "assignedCount",    val: totals.assignedCount },
    { key: "assignedAmount",   val: { money: totals.assignedAmount } },
    { key: "refundsCount",     val: totals.refundsCount },
    { key: "refundsAmount",    val: { money: totals.refundsAmount } },
    { key: "cancelledPercent", val: { percent: totals.cancelledPercent, tone: "danger" } },
    { key: "completedPercent", val: { percent: totals.completedPercent, tone: "success" } },
  ];

  return (
    <>
      {cells.map(({ key, val }, i) => {
        const isLast = i === cells.length - 1;
        const sep = edge === "end" && isLast ? edgeCls : "";

        if (val === null) return <td key={key} className={`px-4 py-3 ${sep}`} />;

        if (val && typeof val === "object" && "money" in val) {
          return (
            <td key={key} className={`px-4 py-3 text-[#9C6402] whitespace-nowrap ${sep}`}>
              {fmtMoney(val.money)} <span className="text-gray-400 text-[11px] font-normal">ر.س</span>
            </td>
          );
        }
        if (val && typeof val === "object" && "percent" in val) {
          return (
            <td key={key} className={`px-4 py-3 whitespace-nowrap ${sep}`}>
              <PercentCell value={val.percent} tone={val.tone} />
            </td>
          );
        }
        return (
          <td key={key} className={`px-4 py-3 whitespace-nowrap ${sep}`}>
            {val}
          </td>
        );
      })}
    </>
  );
}

// مفاتيح الأعمدة القابلة للإخفاء (بالترتيب لكل scope)
const METRIC_KEYS = [
  "tripsCount", "tripsAmount",
  "newTripsCount", "newTripsAmount",
  "assignedCount", "assignedAmount",
  "refundsCount", "refundsAmount",
  "cancelledPercent", "completedPercent",
];

// أعمدة toggle الجدول — مطابقة لـ hiddenCols keys
const TABLE_VIS_COLUMNS = [
  ...METRIC_KEYS.map((k, i) => ({ key: `inside-${k}`,  label: `داخل: ${METRIC_HEADERS[i]}` })),
  ...METRIC_KEYS.map((k, i) => ({ key: `outside-${k}`, label: `خارج: ${METRIC_HEADERS[i]}` })),
];

export default function EmployeeReportsPage() {
  const { searchQuery } = useGlobalSearch();
  const navigate = useNavigate();
  const [exportOpen, setExportOpen] = useState(false);
  const [filterDateRange, setFilterDateRange] = useState("");

  // الأعمدة المخفية — Set من "inside-tripsCount" أو "outside-tripsAmount" إلخ
  const [hiddenCols, setHiddenCols] = useState(new Set());

  const toggleCol = (key) =>
    setHiddenCols((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  const goToProfile = (id) => navigate(`/employee-profile?id=${encodeURIComponent(id)}`);

  const employees = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    let list = term
      ? MOCK_EMPLOYEE_REPORTS.filter(
          (e) =>
            e.name.toLowerCase().includes(term)
            || e.phone.includes(term)
            || e.role.toLowerCase().includes(term)
            || (e.accountName || "").toLowerCase().includes(term),
        )
      : MOCK_EMPLOYEE_REPORTS;
    list = filterByDateRange(list, filterDateRange, (e) => e.created_at ?? e.createdAt);
    return list;
  }, [searchQuery, filterDateRange]);

  const totals = useMemo(
    () =>
      employees.reduce(
        (acc, e) => ({
          inside: sumScope(acc.inside, e.inside),
          outside: sumScope(acc.outside, e.outside),
        }),
        { inside: emptyScope(), outside: emptyScope() },
      ),
    [employees],
  );

  // حساب عدد الأعمدة المرئية (مش محتاجها للـ colSpan بعد كده لكن محتاجاها للتصدير)
  const _insideVisible  = METRIC_KEYS.filter((k) => !hiddenCols.has(`inside-${k}`)).length;
  const _outsideVisible = METRIC_KEYS.filter((k) => !hiddenCols.has(`outside-${k}`)).length;

  const handleExport = (selectedKeys) => {
    const rows = buildEmployeeRows(employees, selectedKeys, hiddenCols);
    exportToExcel(rows, "تقارير_الموظفين");
  };

  return (
    <div className="w-full space-y-5 pb-8" dir="rtl">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 flex items-center justify-between gap-3">
        <div className="text-right">
          <h1 className="text-xl font-bold text-gray-800">تقارير الموظفين</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            اضغط على اسم الموظف للانتقال إلى بروفايل الموظفين
          </p>
        </div>
        <button
          onClick={() => setExportOpen(true)}
          className="flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#c9a84c] text-white text-sm font-semibold hover:bg-[#b8943e] transition-colors shadow-sm flex-shrink-0"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          تصدير Excel
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm px-5 py-3 flex flex-wrap items-end gap-3">
        <DateRangeFilter value={filterDateRange} onChange={setFilterDateRange} />
      </div>

      {employees.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 py-16 text-center text-sm text-gray-400">
          لا توجد نتائج مطابقة
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-gray-800">سجل أداء الموظفين</h3>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              <ColVisibilityToggle
                columns={TABLE_VIS_COLUMNS}
                hidden={hiddenCols}
                onToggle={toggleCol}
              />
              <span className="text-xs text-gray-500 bg-gray-50 border border-gray-100 rounded-full px-3 py-1">
                {employees.length} موظف
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right min-w-[1900px]" style={{ borderCollapse: "collapse" }}>
              {/* colgroup — visibility:collapse هو الطريقة الصح لإخفاء أعمدة بدون إزاحة */}
              <colgroup>
                <col />{/* اسم الموظف */}
                <col />{/* الهاتف */}
                <col />{/* الدور */}
                {METRIC_KEYS.map((key) => (
                  <col
                    key={`col-inside-${key}`}
                    style={hiddenCols.has(`inside-${key}`) ? { visibility: "collapse" } : {}}
                  />
                ))}
                {METRIC_KEYS.map((key) => (
                  <col
                    key={`col-outside-${key}`}
                    style={hiddenCols.has(`outside-${key}`) ? { visibility: "collapse" } : {}}
                  />
                ))}
              </colgroup>
              <thead className="border-b border-gray-100">
                <tr className="bg-gray-50">
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 whitespace-nowrap" rowSpan={2}>
                    اسم الموظف
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 whitespace-nowrap" rowSpan={2}>
                    الهاتف
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 whitespace-nowrap border-l-[3px] border-l-[#c9a84c]/70" rowSpan={2}>
                    الدور
                  </th>
                  <th
                    colSpan={SCOPE_COLS}
                    className="px-4 py-2.5 text-xs font-bold text-[#9C6402] whitespace-nowrap border-l-[3px] border-l-[#c9a84c]/70 bg-amber-50/70 text-center"
                  >
                    داخل الأكونت
                  </th>
                  <th
                    colSpan={SCOPE_COLS}
                    className="px-4 py-2.5 text-xs font-bold text-slate-700 whitespace-nowrap bg-slate-100 text-center"
                  >
                    خارج الأكونت
                  </th>
                </tr>
                <tr className="bg-gray-50/80">
                  {METRIC_KEYS.map((key, i) => {
                    const colId = `inside-${key}`;
                    const hidden = hiddenCols.has(colId);
                    const label = METRIC_HEADERS[i];
                    return (
                      <th
                        key={colId}
                        className={`px-4 py-3 text-xs font-semibold text-gray-500 whitespace-nowrap bg-amber-50/40 ${
                          i === SCOPE_COLS - 1 ? "border-l-[3px] border-l-[#c9a84c]/70" : ""
                        }`}
                      >
                        {!hidden && (
                          <span className="flex items-center gap-1 group">
                            <span>{label}</span>
                            <button
                              onClick={() => toggleCol(colId)}
                              title={`إخفاء: ${label}`}
                              className="opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                            >
                              <svg className="w-3 h-3 text-gray-300 hover:text-red-400 transition-colors" viewBox="0 0 20 20" fill="currentColor">
                                <path fillRule="evenodd" d="M3.707 7.293a1 1 0 00-1.414 1.414l6 6a1 1 0 001.414 0l6-6a1 1 0 00-1.414-1.414L10 12.586 3.707 7.293z" clipRule="evenodd"/>
                              </svg>
                            </button>
                          </span>
                        )}
                      </th>
                    );
                  })}
                  {METRIC_KEYS.map((key, i) => {
                    const colId = `outside-${key}`;
                    const hidden = hiddenCols.has(colId);
                    const label = METRIC_HEADERS[i];
                    return (
                      <th
                        key={colId}
                        className="px-4 py-3 text-xs font-semibold text-gray-500 whitespace-nowrap bg-slate-50"
                      >
                        {!hidden && (
                          <span className="flex items-center gap-1 group">
                            <span>{label}</span>
                            <button
                              onClick={() => toggleCol(colId)}
                              title={`إخفاء: ${label}`}
                              className="opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                            >
                              <svg className="w-3 h-3 text-gray-300 hover:text-red-400 transition-colors" viewBox="0 0 20 20" fill="currentColor">
                                <path fillRule="evenodd" d="M3.707 7.293a1 1 0 00-1.414 1.414l6 6a1 1 0 001.414 0l6-6a1 1 0 00-1.414-1.414L10 12.586 3.707 7.293z" clipRule="evenodd"/>
                              </svg>
                            </button>
                          </span>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {employees.map((emp) => (
                  <tr
                    key={emp.id}
                    className="hover:bg-gray-50/60 cursor-pointer"
                    onClick={() => goToProfile(emp.id)}
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link
                        to={`/employee-profile?id=${encodeURIComponent(emp.id)}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-medium text-[#c9a84c] hover:underline"
                      >
                        {emp.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap" dir="ltr">{emp.phone}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap border-l-[3px] border-l-[#c9a84c]/70">{emp.role}</td>
                    <ScopeCells scope={emp.inside} edge="end" scopeKey="inside" />
                    <ScopeCells scope={emp.outside} scopeKey="outside" />
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#f9f6f0] border-t border-gray-200 font-bold text-gray-800">
                  <td className="px-4 py-3 whitespace-nowrap border-l-[3px] border-l-[#c9a84c]/70" colSpan={3}>
                    الإجمالي
                  </td>
                  <ScopeTotals totals={totals.inside} edge="end" />
                  <ScopeTotals totals={totals.outside} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      <ExportColumnsModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        columns={EXPORT_COLUMNS}
        onExport={handleExport}
        title="تصدير تقارير الموظفين"
      />
    </div>
  );
}
