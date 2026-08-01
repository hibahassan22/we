import { useState } from "react";
import ExportColumnsModal from "./ExportColumnsModal";
import { exportToExcel } from "../lib/exportExcel";

const MOCK_CHANGELOG = [
  { id: 1, employee: "أحمد محمد",  event: "تعديل رحلة #1042",      date: "١٢/٠٧/٢٠٢٥" },
  { id: 2, employee: "سارة علي",   event: "إنشاء رحلة #1043",      date: "١٢/٠٧/٢٠٢٥" },
  { id: 3, employee: "محمود حسن",  event: "إلغاء رحلة #1039",      date: "١١/٠٧/٢٠٢٥" },
  { id: 4, employee: "نورا خالد",  event: "إضافة دفعة رحلة #1040", date: "١١/٠٧/٢٠٢٥" },
  { id: 5, employee: "أحمد محمد",  event: "تغيير حالة سائق #88",   date: "١٠/٠٧/٢٠٢٥" },
  { id: 6, employee: "سارة علي",   event: "إنشاء رحلة #1041",      date: "١٠/٠٧/٢٠٢٥" },
  { id: 7, employee: "محمود حسن",  event: "تعديل بيانات عميل",     date: "٠٩/٠٧/٢٠٢٥" },
  { id: 8, employee: "نورا خالد",  event: "رفض طلب استرداد",       date: "٠٩/٠٧/٢٠٢٥" },
  { id: 9, employee: "أحمد محمد",  event: "إنشاء رحلة #1038",      date: "٠٨/٠٧/٢٠٢٥" },
  { id: 10, employee: "سارة علي",  event: "تعديل رحلة #1035",      date: "٠٨/٠٧/٢٠٢٥" },
];

const EXPORT_COLUMNS = [
  { key: "employee", label: "الموظف" },
  { key: "event",    label: "الحدث"  },
  { key: "date",     label: "التاريخ" },
];

const COL_LABEL_MAP = Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.key, c.label]));

export default function ChangelogPage() {
  const [exportOpen, setExportOpen] = useState(false);

  const handleExport = (keys) => {
    const rows = MOCK_CHANGELOG.map((row) => {
      const out = {};
      for (const k of keys) out[COL_LABEL_MAP[k]] = row[k] ?? "";
      return out;
    });
    exportToExcel(rows, "سجل_التغييرات");
  };

  return (
    <div className="w-full space-y-5 pb-8" dir="rtl">
      <div className="bg-white rounded-2xl shadow-sm px-5 py-4 flex items-center justify-between gap-3">
        <div className="text-right">
          <h1 className="text-2xl font-semibold text-[#c9a84c]">سجل التغييرات</h1>
          <p className="text-xs text-gray-400 mt-0.5">جميع التغييرات التي أجراها الموظفون على النظام</p>
        </div>
        <button
          type="button"
          onClick={() => setExportOpen(true)}
          className="flex items-center gap-1.5 px-4 py-2 bg-[#c9a84c] hover:bg-[#b8973d] rounded-xl text-sm font-bold text-white transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          تصدير Excel
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
        <table className="w-full text-sm text-right">
          <thead>
            <tr className="border-b border-gray-100">
              <th className="px-6 py-4 text-gray-500 font-medium">الموظف</th>
              <th className="px-6 py-4 text-gray-500 font-medium">الحدث</th>
              <th className="px-6 py-4 text-gray-500 font-medium">التاريخ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {MOCK_CHANGELOG.map((row) => (
              <tr key={row.id} className="hover:bg-gray-50/50 transition-colors">
                <td className="px-6 py-3.5 font-medium text-gray-800">{row.employee}</td>
                <td className="px-6 py-3.5 text-gray-600">{row.event}</td>
                <td className="px-6 py-3.5 text-gray-400">{row.date}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ExportColumnsModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        columns={EXPORT_COLUMNS}
        onExport={handleExport}
        title="تصدير سجل التغييرات"
      />
    </div>
  );
}
