import { useState, useRef, useMemo } from "react";
import { createPortal } from "react-dom";

/**
 * ColVisibilityToggle
 *
 * Props:
 *  - columns:  Array<{ key: string, label: string }>   — full column list
 *  - hidden:   Set<string>                             — keys of hidden columns
 *  - onToggle: (key: string) => void                   — toggle one column
 */
export default function ColVisibilityToggle({ columns, hidden, onToggle }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef(null);
  const dropRef = useRef(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const handleOpen = () => {
    setOpen((v) => {
      if (!v && btnRef.current) {
        const rect = btnRef.current.getBoundingClientRect();
        setPos({ top: rect.bottom + window.scrollY + 6, left: rect.left + window.scrollX });
      }
      return !v;
    });
  };

  // Close on outside click
  useMemo(() => {
    if (!open) return;
    const handler = (e) => {
      if (
        btnRef.current && !btnRef.current.contains(e.target) &&
        dropRef.current && !dropRef.current.contains(e.target)
      ) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const hiddenCount = hidden.size;

  const showAll = () => {
    columns.forEach((c) => { if (hidden.has(c.key)) onToggle(c.key); });
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={handleOpen}
        className={`flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-semibold transition-colors ${
          hiddenCount > 0
            ? "border-[#c9a84c] bg-amber-50 text-[#9C6402]"
            : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
        }`}
      >
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7" />
        </svg>
        الأعمدة
        {hiddenCount > 0 && (
          <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#c9a84c] text-white text-[10px] font-bold">
            {hiddenCount}
          </span>
        )}
        <svg
          className={`w-3 h-3 transition-transform ${open ? "rotate-180" : ""}`}
          fill="none" stroke="currentColor" viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && createPortal(
        <div
          ref={dropRef}
          dir="rtl"
          style={{ position: "fixed", top: pos.top, left: pos.left, zIndex: 9999 }}
          className="bg-white border border-gray-200 rounded-2xl shadow-xl p-3 w-56"
        >
          <div className="flex items-center justify-between mb-2 pb-2 border-b border-gray-100">
            <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wide">إظهار / إخفاء</p>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={showAll}
                className="text-[11px] text-[#c9a84c] font-semibold hover:underline"
              >
                إظهار الكل
              </button>
            )}
          </div>
          <div className="space-y-0.5 max-h-72 overflow-y-auto">
            {columns.map((col) => {
              const visible = !hidden.has(col.key);
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => onToggle(col.key)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-right text-xs font-medium transition-colors ${
                    visible ? "text-gray-700 hover:bg-gray-50" : "text-gray-400 hover:bg-gray-50"
                  }`}
                >
                  <span>{col.label}</span>
                  <span className={`flex-shrink-0 w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${
                    visible ? "bg-[#c9a84c] border-[#c9a84c]" : "border-gray-300"
                  }`}>
                    {visible && (
                      <svg className="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
