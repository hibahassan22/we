import { useEffect, useState } from "react";
import {
  MONTH_LABELS,
  CURRENT_MONTH,
  getEmployeeMonthStats,
  targetPercentOfBase,
} from "../../lib/employeeReportsData.js";

const fmtMoney = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : "0";
};

function DetailField({ label, value, dir }) {
  return (
    <div className="text-right space-y-1">
      <p className="text-xs text-gray-400">{label}</p>
      <p className="text-sm font-medium text-gray-800 bg-gray-50 border border-gray-100 rounded-xl px-4 py-2.5" dir={dir}>
        {value ?? "—"}
      </p>
    </div>
  );
}

function StatCard({ label, value, money = false, tone = "default" }) {
  const valueCls =
    tone === "gold"
      ? "text-[#9C6402]"
      : tone === "danger"
        ? "text-red-600"
        : tone === "success"
          ? "text-green-700"
          : "text-gray-800";

  return (
    <div className="rounded-xl bg-white border border-gray-100 p-3 text-right">
      <p className="text-[11px] text-gray-400">{label}</p>
      <p className={`text-lg font-extrabold mt-1 ${valueCls}`}>
        {money ? (
          <>
            {fmtMoney(value)}
            <span className="text-xs font-normal text-gray-400 mr-1">ر.س</span>
          </>
        ) : (
          value
        )}
      </p>
    </div>
  );
}

function ScopeStatsBlock({ title, scope, tone = "amber" }) {
  const boxCls =
    tone === "amber"
      ? "border-amber-100 bg-amber-50/50"
      : "border-slate-200 bg-slate-50/80";
  const titleCls = tone === "amber" ? "text-[#9C6402]" : "text-slate-700";
  const s = scope || {};

  return (
    <div className={`rounded-2xl border p-4 space-y-3 ${boxCls}`}>
      <p className={`text-sm font-bold ${titleCls}`}>{title}</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        <StatCard label="عدد الرحلات" value={s.tripsCount ?? 0} />
        <StatCard label="عدد الرحلات الجديدة" value={s.newTripsCount ?? 0} />
        <StatCard label="عدد الرحلات الفائتة" value={s.assignedCount ?? 0} />
        <StatCard label="عدد الرحلات الملغية" value={s.refundsCount ?? 0} tone="danger" />
        <StatCard label="مبلغ الدخل" value={s.income ?? 0} money tone="gold" />
        <StatCard label="مبلغ الإرجاعات" value={s.refundsAmount ?? 0} money tone="danger" />
        <StatCard label="المبلغ الصافي" value={s.net ?? 0} money tone="success" />
      </div>
    </div>
  );
}

/**
 * محتوى بروفايل الموظف — يُستخدم في المودال وصفحة البروفايل
 */
export default function EmployeeProfileContent({
  employee,
  monthKey: controlledMonth,
  onMonthChange,
  showHeader = true,
}) {
  const [monthKey, setMonthKey] = useState(controlledMonth || CURRENT_MONTH);

  useEffect(() => {
    if (controlledMonth) setMonthKey(controlledMonth);
  }, [controlledMonth]);

  useEffect(() => {
    if (!controlledMonth) setMonthKey(CURRENT_MONTH);
  }, [employee?.id, controlledMonth]);

  if (!employee) {
    return (
      <p className="text-center text-sm text-gray-400 py-10">اختر موظفاً لعرض البروفايل</p>
    );
  }

  const handleMonth = (key) => {
    setMonthKey(key);
    onMonthChange?.(key);
  };

  const monthData = employee.monthlyTargets?.[monthKey] ?? { employeeTarget: 0, mainTarget: 0 };
  const percentOfBase = targetPercentOfBase(monthData.employeeTarget, monthData.mainTarget);
  const stats = getEmployeeMonthStats(employee, monthKey);

  return (
    <div className="space-y-4" dir="rtl">
      {showHeader && (
        <div className="flex items-center gap-3">
          <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#9C6402] to-[#E6C76A] flex items-center justify-center text-white font-bold text-xl shrink-0">
            {(employee.name?.[0] || "؟").toUpperCase()}
          </div>
          <div className="text-right min-w-0">
            <p className="font-bold text-gray-800 text-lg truncate">{employee.name}</p>
            <p className="text-xs text-gray-400 mt-0.5">{employee.role}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <DetailField label="الاسم" value={employee.name} />
        <DetailField label="رقم الهاتف" value={employee.phone} dir="ltr" />
        <DetailField label="الدور" value={employee.role} />
        <DetailField label="الأكونت التابع له" value={employee.accountName} />
        <DetailField label="رقم الأكونت" value={employee.accountPhone} dir="ltr" />
      </div>

      <div className="rounded-2xl border border-amber-100 bg-[#faf7f0] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <p className="text-sm font-bold text-[#9C6402]">التارجت والأداء حسب الشهر</p>
          <div className="relative w-full sm:w-48">
            <select
              value={monthKey}
              onChange={(e) => handleMonth(e.target.value)}
              className="w-full h-10 border border-amber-200 rounded-xl px-3 text-sm bg-white text-right appearance-none focus:border-[#c9a84c] focus:outline-none"
            >
              {Object.entries(MONTH_LABELS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
            <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-white border border-amber-100 p-3 text-right">
            <p className="text-[11px] text-gray-400">التارجت المحقق</p>
            <p className="text-lg font-extrabold text-gray-800 mt-1">
              {fmtMoney(monthData.employeeTarget)}
              <span className="text-xs font-normal text-gray-400 mr-1">ر.س</span>
            </p>
          </div>
          <div className="rounded-xl bg-white border border-amber-100 p-3 text-right">
            <p className="text-[11px] text-gray-400">التارجت المستهدف</p>
            <p className="text-lg font-extrabold text-gray-800 mt-1">
              {fmtMoney(monthData.mainTarget)}
              <span className="text-xs font-normal text-gray-400 mr-1">ر.س</span>
            </p>
          </div>
          <div className="rounded-xl bg-white border border-amber-100 p-3 text-right">
            <p className="text-[11px] text-gray-400">نسبته من الأساسي</p>
            <p className="text-lg font-extrabold text-[#9C6402] mt-1">
              {percentOfBase}
              <span className="text-sm font-bold mr-0.5">%</span>
            </p>
            <div className="mt-2 h-2 rounded-full bg-amber-50 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-[#9C6402] to-[#E6C76A]"
                style={{ width: `${Math.min(100, percentOfBase)}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      <ScopeStatsBlock title="داخل الأكونت" scope={stats.inside} tone="amber" />
      <ScopeStatsBlock title="خارج الأكونت" scope={stats.outside} tone="slate" />
    </div>
  );
}
