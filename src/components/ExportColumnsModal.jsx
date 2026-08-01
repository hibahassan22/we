import { useState, useCallback } from "react";
import AppModal from "./ui/AppModal";

/**
 * ExportColumnsModal
 *
 * Props:
 *  - isOpen: bool
 *  - onClose: () => void
 *  - columns: Array<{ key: string, label: string, group?: string }>
 *  - onExport: (selectedKeys: string[]) => void
 *  - title?: string
 */
export default function ExportColumnsModal({ isOpen, onClose, columns = [], onExport, title = "تصدير Excel" }) {
  const [selected, setSelected] = useState(() => new Set(columns.map((c) => c.key)));
  const [exporting, setExporting] = useState(false);

  const toggle = useCallback((key) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }, []);

  const selectAll = () => setSelected(new Set(columns.map((c) => c.key)));
  const clearAll  = () => setSelected(new Set());

  const handleExport = async () => {
    if (selected.size === 0) return;
    setExporting(true);
    try {
      await onExport([...selected]);
    } finally {
      setExporting(false);
      onClose();
    }
  };

  // group columns by their group field
  const groups = [];
  const groupMap = {};
  for (const col of columns) {
    const g = col.group ?? "";
    if (!groupMap[g]) { groupMap[g] = []; groups.push(g); }
    groupMap[g].push(col);
  }

  const allSelected  = selected.size === columns.length;
  const noneSelected = selected.size === 0;

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={`${selected.size} / ${columns.length} عمود محدد`}
      size="lg"
      footer={
        <div className="flex flex-col-reverse sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-gray-200 bg-white py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 active:scale-[0.98] transition-all"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={noneSelected || exporting}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-[#4a4746] py-2.5 text-sm font-semibold text-white hover:bg-[#383534] active:scale-[0.98] transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
          >
            {exporting ? (
              <>
                <svg className="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 12a8 8 0 018-8V4" />
                </svg>
                جاري التصدير…
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                تصدير{selected.size > 0 ? ` (${selected.size} عمود)` : ""}
              </>
            )}
          </button>
        </div>
      }
    >
      {/* Quick actions bar */}
      <div className="flex items-center justify-between mb-4">
        <span className="text-xs text-gray-400">اختر الأعمدة اللي تريد تصديرها</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={selectAll}
            disabled={allSelected}
            className="text-[11px] px-2.5 py-1 rounded-lg border border-gray-200 text-[#9C6402] font-medium hover:bg-amber-50 disabled:opacity-40 transition-colors"
          >
            تحديد الكل
          </button>
          <button
            type="button"
            onClick={clearAll}
            disabled={noneSelected}
            className="text-[11px] px-2.5 py-1 rounded-lg border border-gray-200 text-gray-500 font-medium hover:bg-gray-100 disabled:opacity-40 transition-colors"
          >
            إلغاء الكل
          </button>
        </div>
      </div>

      {/* Column groups */}
      <div className="space-y-5">
        {groups.map((group) => (
          <div key={group}>
            {group && (
              <p className="text-[11px] font-semibold text-[#9C6402] uppercase tracking-wide mb-2 pb-1 border-b border-amber-100">
                {group}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              {groupMap[group].map((col) => {
                const checked = selected.has(col.key);
                return (
                  <label
                    key={col.key}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border cursor-pointer select-none transition-all ${
                      checked
                        ? "border-[#c9a84c]/60 bg-amber-50/70 text-gray-800"
                        : "border-gray-200 bg-white text-gray-500 hover:border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    <span
                      className={`flex-shrink-0 w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${
                        checked ? "bg-[#c9a84c] border-[#c9a84c]" : "border-gray-300"
                      }`}
                    >
                      {checked && (
                        <svg className="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </span>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => toggle(col.key)}
                    />
                    <span className="text-xs font-medium leading-snug">{col.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </AppModal>
  );
}
