import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import AppModal, { modalInputClass } from "./ui/AppModal";
import { fetchSalesList } from "../services/salesService.js";
import { createTripWithoutDriver } from "../services/tripService.js";
import { fetchCustomersList } from "../services/customerService.js";
import { findCurrentSalesRecord, resolveSalesUidForApi } from "../lib/assignmentContext.js";
import { fetchBrokers } from "../services/brokerService.js";
import AddClientModal from "./clients/AddClientModal";
import BrokerFormModal from "./brokers/BrokerFormModal.jsx";
import { buildTripCreatePayload, mapOperationDays } from "../lib/tripFormUtils.js";
import {
  sanitizePhoneInputFiveStart,
  validatePhoneTenDigitsFiveStart,
  normalizeSaudiPhoneForInputFiveStart,
} from "../lib/phoneValidation.js";
import { usePermissions } from "../hooks/usePermissions.js";
import { API_PERM } from "../lib/apiPermissionIds.js";
import { PERMISSIONS } from "../lib/permissions.js";
import { useToast } from "../lib/toast";
import MapPickerModal, { MapPointButton } from "./ui/MapPickerModal";
import { useNationalities } from "../hooks/useNationalities.js";

// ── Shared primitives ──────────────────────────────────────────────
const Pill = ({ label, active, onClick }) => (
  <button onClick={onClick} className={`flex-1 py-3 rounded-xl text-sm font-medium border transition-all ${active ? "border-[#c9a84c] bg-[#c9a84c] text-white" : "border-gray-200 bg-white text-gray-600 hover:border-[#c9a84c]"}`}>{label}</button>
);

const DayBtn = ({ label, short, active, onClick }) => (
  <button onClick={onClick} className={`flex flex-col items-center justify-center w-12 h-12 rounded-xl text-xs font-bold border transition-all ${active ? "bg-[#c9a84c] border-[#c9a84c] text-white" : "bg-white border-gray-200 text-gray-600 hover:border-[#c9a84c]"}`}>
    <span className="text-base">{short}</span><span className="text-[10px]">{label}</span>
  </button>
);

const Field = ({ label, children }) => (
  <div className="space-y-1.5"><label className="block text-xs font-medium text-gray-600 text-right">{label}</label>{children}</div>
);

const Input = ({ className = "", disabled, ...props }) => (
  <input
    {...props}
    disabled={disabled}
    className={`w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right placeholder-gray-300 disabled:bg-gray-50 disabled:text-gray-500 disabled:cursor-not-allowed ${className}`}
  />
);

function SaudiPhoneInput({ value, onChange, disabled, invalid, hint }) {
  return (
    <div className="space-y-1">
      <div className="flex gap-2" dir="ltr">
        <span className="shrink-0 flex items-center px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm text-gray-600 font-medium">
          +966
        </span>
        <input
          type="tel"
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(sanitizePhoneInputFiveStart(e.target.value))}
          placeholder="5xxxxxxxx"
          maxLength={9}
          disabled={disabled}
          className={`flex-1 rounded-xl border px-3 py-2.5 text-sm focus:outline-none bg-white text-left placeholder-gray-300 disabled:bg-gray-50 disabled:text-gray-500 disabled:cursor-not-allowed ${
            invalid ? "border-red-300 focus:border-red-400" : "border-gray-200 focus:border-[#c9a84c]"
          }`}
        />
      </div>
      {hint && <p className={`text-[11px] text-right ${invalid ? "text-red-600" : "text-gray-400"}`}>{hint}</p>}
    </div>
  );
}

function formatCustomerPhone(phone) {
  const digits = normalizeSaudiPhoneForInputFiveStart(phone);
  return digits || "بدون هاتف";
}

function formatCustomerOption(c) {
  const name = c.name ?? c.full_name ?? "—";
  return `${name} — ${formatCustomerPhone(c.phone)}`;
}

/** تحويل أرقام عربية/فارسية لإنجليزية والإبقاء على أرقام إنجليزية فقط */
function sanitizeEnglishDigits(value) {
  return String(value ?? "")
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06F0))
    .replace(/[^\d.]/g, "")
    .replace(/(\..*)\./g, "$1");
}

/** قائمة خيارات مع بحث */
function OptionsSearchSelect({
  value,
  onChange,
  options = [],
  placeholder = "ابحث...",
  disabled = false,
  allowEmpty = true,
  emptyLabel = "—",
}) {
  const containerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selectedLabel = useMemo(() => {
    if (value == null || value === "") return "";
    const hit = options.find((o) => String(o.value) === String(value));
    return hit?.label ?? String(value);
  }, [options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => String(o.label).toLowerCase().includes(q));
  }, [options, query]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  useEffect(() => {
    const onDoc = (e) => {
      if (!containerRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-right bg-white focus:border-[#c9a84c] focus:outline-none disabled:bg-gray-50 disabled:text-gray-500 disabled:cursor-not-allowed flex items-center justify-between gap-2 ${
          value ? "text-gray-800" : "text-gray-300"
        }`}
      >
        <svg className="w-4 h-4 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
        <span className="truncate flex-1 text-right">{selectedLabel || placeholder}</span>
      </button>
      {open && !disabled && (
        <div className="absolute z-40 mt-1 w-full rounded-xl border border-gray-200 bg-white shadow-lg overflow-hidden">
          <div className="p-2 border-b border-gray-100">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث..."
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-right focus:border-[#c9a84c] focus:outline-none"
            />
          </div>
          <ul className="max-h-52 overflow-y-auto py-1">
            {allowEmpty && (
              <li>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                  }}
                  className="w-full px-3 py-2 text-sm text-right text-gray-400 hover:bg-amber-50"
                >
                  {emptyLabel}
                </button>
              </li>
            )}
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-xs text-gray-400 text-right">لا توجد نتائج</li>
            ) : (
              filtered.map((o) => (
                <li key={String(o.value)}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onChange(o.value);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-sm text-right hover:bg-amber-50 ${
                      String(value) === String(o.value) ? "bg-amber-50 text-[#c9a84c] font-medium" : "text-gray-700"
                    }`}
                  >
                    {o.label}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function CustomerSearchSelect({
  customers,
  value,
  onChange,
  loading,
  disabled,
  canAddClient,
  onAddClient,
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const selected = useMemo(
    () => customers.find((c) => String(c.id) === String(value)),
    [customers, value]
  );

  useEffect(() => {
    if (selected) {
      setQuery(formatCustomerOption(selected));
    } else if (!open) {
      setQuery("");
    }
  }, [selected, open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || (selected && query === formatCustomerOption(selected))) {
      return customers;
    }
    const qDigits = q.replace(/\D/g, "");
    return customers.filter((c) => {
      const name = String(c.name ?? c.full_name ?? "").toLowerCase();
      const phone = String(c.phone ?? "").replace(/\D/g, "");
      const displayPhone = formatCustomerPhone(c.phone).replace(/\D/g, "");
      return (
        name.includes(q) ||
        (qDigits && (phone.includes(qDigits) || displayPhone.includes(qDigits)))
      );
    });
  }, [customers, query, selected]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        if (selected) setQuery(formatCustomerOption(selected));
        else setQuery("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [selected]);

  const handleInputChange = (e) => {
    const next = e.target.value;
    setQuery(next);
    setOpen(true);
    if (selected && next !== formatCustomerOption(selected)) {
      onChange("");
    }
  };

  const handleSelect = (c) => {
    onChange(String(c.id));
    setQuery(formatCustomerOption(c));
    setOpen(false);
  };

  const isSearching = query.trim().length > 0 && (!selected || query !== formatCustomerOption(selected));
  const showAddClient = canAddClient && isSearching && filtered.length === 0 && !loading;

  return (
    <div className="space-y-1">
      <div ref={containerRef} className="flex gap-2 items-stretch">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            value={query}
            onChange={handleInputChange}
            onFocus={() => !disabled && setOpen(true)}
            disabled={disabled || loading}
            placeholder={loading ? "جاري تحميل العملاء..." : "ابحث بالاسم أو رقم الهاتف..."}
            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right placeholder-gray-300 disabled:opacity-60"
            autoComplete="off"
          />
          <div className="absolute left-3 top-3 pointer-events-none text-gray-400">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          {open && !disabled && !loading && (
            <ul className="absolute z-30 mt-1 w-full max-h-52 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg py-1">
              {filtered.length === 0 ? (
                <li className="px-3 py-2.5 text-xs text-gray-400 text-right">
                  {isSearching ? "لا توجد نتائج" : "لا يوجد عملاء"}
                </li>
              ) : (
                filtered.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelect(c)}
                      className={`w-full px-3 py-2.5 text-sm text-right hover:bg-amber-50 transition-colors ${
                        String(c.id) === String(value) ? "bg-amber-50 text-[#c9a84c] font-medium" : "text-gray-700"
                      }`}
                    >
                      {formatCustomerOption(c)}
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
        {showAddClient && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onAddClient?.();
            }}
            className="shrink-0 px-3 py-2 rounded-xl border border-[#c9a84c] text-[#c9a84c] text-xs font-bold hover:bg-amber-50 transition-colors whitespace-nowrap"
          >
            + إضافة عميل
          </button>
        )}
      </div>
    </div>
  );
}

function formatBrokerOption(b) {
  const name = b?.name || "—";
  const code = b?.broker_code || "";
  const phone = b?.phone ? String(b.phone) : "";
  return [name, code, phone].filter(Boolean).join(" — ");
}

function BrokerSearchSelect({
  brokers,
  value,
  onChange,
  loading,
  disabled,
  canAddBroker,
  onAddBroker,
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const selected = useMemo(
    () => brokers.find((b) => String(b.id) === String(value)),
    [brokers, value]
  );

  useEffect(() => {
    if (selected) setQuery(formatBrokerOption(selected));
    else if (!open) setQuery("");
  }, [selected, open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || (selected && query === formatBrokerOption(selected))) return brokers;
    const qDigits = q.replace(/\D/g, "");
    return brokers.filter((b) => {
      const name = String(b.name || "").toLowerCase();
      const code = String(b.broker_code || "").toLowerCase();
      const phone = String(b.phone || "").replace(/\D/g, "");
      return (
        name.includes(q) ||
        code.includes(q) ||
        (qDigits && phone.includes(qDigits))
      );
    });
  }, [brokers, query, selected]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        if (selected) setQuery(formatBrokerOption(selected));
        else setQuery("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [selected]);

  const handleInputChange = (e) => {
    const next = e.target.value;
    setQuery(next);
    setOpen(true);
    if (selected && next !== formatBrokerOption(selected)) onChange("");
  };

  const handleSelect = (b) => {
    onChange(String(b.id));
    setQuery(formatBrokerOption(b));
    setOpen(false);
  };

  const isSearching = query.trim().length > 0 && (!selected || query !== formatBrokerOption(selected));
  const showAdd =
    canAddBroker && isSearching && filtered.length === 0 && !loading;

  return (
    <div className="space-y-2">
      <div ref={containerRef} className="flex gap-2 items-stretch">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            value={query}
            onChange={handleInputChange}
            onFocus={() => !disabled && setOpen(true)}
            disabled={disabled || loading}
            placeholder={loading ? "جاري تحميل الوسطاء..." : "ابحث بالاسم أو الكود أو الهاتف..."}
            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right placeholder-gray-300 disabled:opacity-60"
            autoComplete="off"
          />
          <div className="absolute left-3 top-3 pointer-events-none text-gray-400">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          {open && !disabled && !loading && (
            <ul className="absolute z-50 mt-1 w-full max-h-80 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg py-1">
              {filtered.length === 0 ? (
                <li className="px-3 py-3 text-xs text-gray-400 text-right">
                  {isSearching ? "لا توجد نتائج" : "لا يوجد وسطاء"}
                </li>
              ) : (
                filtered.map((b) => (
                  <li key={b.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelect(b)}
                      className={`w-full px-3 py-3 text-sm text-right hover:bg-amber-50 transition-colors ${
                        String(b.id) === String(value) ? "bg-amber-50 text-[#c9a84c] font-medium" : "text-gray-700"
                      }`}
                    >
                      <span className="block font-medium">{b.name}</span>
                      <span className="block text-xs text-gray-400 mt-0.5" dir="ltr">
                        {[b.broker_code, b.phone].filter(Boolean).join(" · ")}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
        {showAdd && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onAddBroker?.();
            }}
            className="shrink-0 px-3 py-2 rounded-xl border border-[#c9a84c] text-[#c9a84c] text-xs font-bold hover:bg-amber-50 transition-colors whitespace-nowrap"
          >
            + إضافة وسيط
          </button>
        )}
      </div>
      {value && selected && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="text-xs text-gray-400 hover:text-red-500"
        >
          إزالة الوسيط المختار
        </button>
      )}
    </div>
  );
}

const Sel = ({ children, value, onChange, placeholder, disabled = false }) => (
  <div className="relative">
    <select
      value={value}
      onChange={onChange}
      disabled={disabled}
      className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right appearance-none disabled:bg-gray-50 disabled:text-gray-500 disabled:cursor-not-allowed"
    >
      {placeholder != null && (
        <option value="" disabled hidden>
          {placeholder}
        </option>
      )}
      {children}
    </select>
    <div className="absolute left-3 top-3 pointer-events-none text-gray-400"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg></div>
  </div>
);

const Toggle = ({ on, onToggle, label, sub }) => (
  <div className="flex items-center justify-between gap-3 py-1">
    <button
      type="button"
      onClick={onToggle}
      dir="ltr"
      aria-pressed={on}
      className={`relative w-11 h-6 rounded-full shrink-0 p-0.5 overflow-hidden transition-colors ${
        on ? "bg-[#c9a84c]" : "bg-gray-300"
      }`}
    >
      <span
        className={`block w-5 h-5 bg-white rounded-full shadow-sm transition-transform duration-200 ${
          on ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
    <div className="text-right min-w-0">
      <p className="text-xs font-semibold text-gray-700">{label}</p>
      {sub && <p className="text-[10px] text-gray-400">{sub}</p>}
    </div>
  </div>
);

const Section = ({ icon, title, sub, children, allowOverflow }) => (
  <div className={`bg-white rounded-2xl border border-gray-100 shadow-sm ${allowOverflow ? "overflow-visible" : "overflow-hidden"}`}>
    <div className="flex items-center justify-end gap-3 px-5 py-4 border-b border-gray-50">
      <div className="text-right"><p className="text-sm font-bold text-gray-800">{title}</p>{sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}</div>
      <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg,#9C6402,#E6C76A)" }}>{icon}</div>
    </div>
    <div className="p-5">{children}</div>
  </div>
);

const PinIcon = () => (
  <svg className="w-4 h-4 text-[#c9a84c] absolute left-3 top-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
  </svg>
);

function createEmptyStop() {
  return {
    fromCity: "",
    toCity: "",
    fromCoords: null,
    toCoords: null,
    fromLabel: "",
    toLabel: "",
  };
}

function createEmptyDayRoute() {
  return {
    stops: [createEmptyStop()],
    departureTime: "",
    returnTime: "",
  };
}

function normalizeDayRoute(raw) {
  if (!raw) return createEmptyDayRoute();
  if (Array.isArray(raw)) {
    return {
      stops: raw.length ? raw : [createEmptyStop()],
      departureTime: "",
      returnTime: "",
    };
  }
  return {
    stops: Array.isArray(raw.stops) && raw.stops.length ? raw.stops : [createEmptyStop()],
    departureTime: raw.departureTime ?? "",
    returnTime: raw.returnTime ?? "",
  };
}

function cloneDayRoute(day) {
  const n = normalizeDayRoute(day);
  return {
    departureTime: n.departureTime,
    returnTime: n.returnTime,
    stops: n.stops.map((s) => ({ ...s })),
  };
}

/** تحويل YYYY-MM-DD → dd/mm/yy للعرض */
function formatDateDDMMYY(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(-2)}`;
}

/** تاريخ — تقويم، والعرض بصيغة dd/mm/yy */
function DateInput({ value, onChange, className = "" }) {
  const ref = useRef(null);
  const display = formatDateDDMMYY(value);

  const openPicker = () => {
    try {
      ref.current?.showPicker?.();
    } catch {
      /* ignore */
    }
    ref.current?.focus();
  };

  return (
    <div
      className={`relative cursor-pointer ${className}`}
      onClick={openPicker}
      dir="ltr"
    >
      {/* العرض للمستخدم */}
      <div
        className={`w-full rounded-xl border border-gray-200 px-3 py-2.5 pl-9 text-sm bg-white text-left pointer-events-none ${
          display ? "text-gray-800" : "text-gray-300"
        }`}
      >
        {display || "dd/mm/yy"}
      </div>
      {/* التقويم الأصلي — شفاف فوق الحقل */}
      <input
        ref={ref}
        type="date"
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        tabIndex={0}
      />
      <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      </div>
    </div>
  );
}

/** وقت — الضغط في أي مكان يفتح منتقي الوقت */
function TimeInput({ value, onChange, className = "" }) {
  const ref = useRef(null);
  const openPicker = () => {
    try { ref.current?.showPicker?.(); } catch { /* ignore */ }
    ref.current?.focus();
  };
  return (
    <div className="relative cursor-pointer" onClick={openPicker}>
      <input
        ref={ref}
        type="time"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right cursor-pointer ${className}`}
      />
    </div>
  );
}

const DAYS = [
  { id: "sat", short: "س", label: "السبت" }, { id: "sun", short: "ح", label: "الأحد" },
  { id: "mon", short: "ن", label: "الاثنين" }, { id: "tue", short: "ث", label: "الثلاثاء" },
  { id: "wed", short: "ر", label: "الأربعاء" }, { id: "thu", short: "خ", label: "الخميس" },
  { id: "fri", short: "ج", label: "الجمعة" },
];

// ── Modal wrapper ──────────────────────────────────────────────────
function Modal({ title, sub, onClose, children, footer }) {
  return (
    <AppModal isOpen onClose={onClose} title={title} subtitle={sub} size="md" footer={footer}>
      <div className="space-y-4">{children}</div>
    </AppModal>
  );
}

// ── Modal 1: إضافة استثناء زمني (أيام أسبوع → تواريخ الرحلة) ───────
function ExceptionModal({ onClose, dateFrom, dateTo, onConfirm }) {
  const [selectedDays, setSelectedDays] = useState([]);
  const [departTime, setDepartTime] = useState("");
  const [returnTime, setReturnTime] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const toggleDay = (id) => {
    setSelectedDays((prev) => (prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]));
    setError("");
  };

  const matchedRows = getOperationDayRows(selectedDays, dateFrom, dateTo);

  const handleAdd = () => {
    if (!dateFrom || !dateTo) {
      setError("حددي أولاً من تاريخ وإلى تاريخ للرحلة");
      return;
    }
    if (!selectedDays.length) {
      setError("اختاري يوم واحد على الأقل من أيام الأسبوع");
      return;
    }
    if (!departTime) {
      setError("حددي وقت الانطلاق للاستثناء");
      return;
    }
    if (!matchedRows.length) {
      setError("مفيش تواريخ مطابقة للأيام دي داخل فترة الرحلة");
      return;
    }

    const exceptions = matchedRows.map((row) => ({
      exception_date: row.iso,
      departure_time: departTime,
      return_time: returnTime || "",
      notes: note.trim(),
      _label: row.label,
      _dayId: Object.keys(DAY_ID_TO_JS).find((k) => DAY_ID_TO_JS[k] === row.date.getDay()),
    }));
    onConfirm?.(exceptions);
    onClose();
  };

  return (
    <Modal
      title="إضافة استثناء زمني"
      sub="اختاري أيام الأسبوع — هنحوّلها لتواريخ داخل فترة الرحلة"
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={handleAdd}
          className="w-full bg-[#4a4644] hover:bg-black text-white text-sm font-semibold py-3 rounded-xl transition-colors"
        >
          إضافة الاستثناء
          {matchedRows.length > 0 ? ` (${matchedRows.length} يوم)` : ""}
        </button>
      }
    >
      {(!dateFrom || !dateTo) && (
        <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 text-right">
          حددي «من تاريخ» و«إلى تاريخ» في مواعيد الرحلة أولاً
        </p>
      )}

      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-gray-600 text-right">أيام الاستثناء *</p>
        <div className="flex gap-1.5 flex-wrap justify-end">
          {DAYS.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => toggleDay(d.id)}
              className={`flex flex-col items-center justify-center w-11 h-11 rounded-xl text-xs font-bold border transition-all ${
                selectedDays.includes(d.id)
                  ? "bg-[#c9a84c] border-[#c9a84c] text-white"
                  : "bg-white border-gray-200 text-gray-600 hover:border-[#c9a84c]"
              }`}
            >
              <span className="text-sm">{d.short}</span>
              <span className="text-[9px]">{d.label}</span>
            </button>
          ))}
        </div>
        {matchedRows.length > 0 && (
          <ul className="mt-2 space-y-1 max-h-28 overflow-y-auto">
            {matchedRows.map((row) => (
              <li key={row.iso} className="text-[11px] text-gray-500 text-right bg-gray-50 rounded-lg px-2.5 py-1.5">
                {row.label}
                <span className="text-gray-300 mr-2" dir="ltr">{row.iso}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="وقت الانطلاق *">
          <TimeInput value={departTime} onChange={setDepartTime} />
        </Field>
        <Field label="وقت العودة">
          <TimeInput value={returnTime} onChange={setReturnTime} />
        </Field>
      </div>

      <Field label="إضافة ملاحظة">
        <textarea
          rows="3"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="ادخل اي ملاحظات اضافية"
          className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right resize-none placeholder-gray-300"
        />
      </Field>

      {error && (
        <p className="text-[11px] text-red-600 text-right font-medium">{error}</p>
      )}
    </Modal>
  );
}

// ── Modal 2: نسخ الجدول الزمني ────────────────────────────────────
function CopyScheduleModal({ onClose, dayOptions, onConfirm }) {
  const [fromDayIdx, setFromDayIdx] = useState(
    dayOptions.length ? String(dayOptions[0].idx) : "",
  );

  return (
    <Modal
      title="نسخ الجدول الزمني"
      sub="اختر اليوم الذي تريد نسخ المسار والأوقات منه"
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={() => {
            if (fromDayIdx === "") return;
            onConfirm(Number(fromDayIdx));
            onClose();
          }}
          disabled={fromDayIdx === ""}
          className="w-full bg-[#4a4644] hover:bg-black text-white text-sm font-semibold py-3 rounded-xl transition-colors disabled:opacity-40"
        >
          نسخ الجدول
        </button>
      }
    >
      <Field label="اختر اليوم">
        <Sel value={fromDayIdx} onChange={(e) => setFromDayIdx(e.target.value)}>
          <option value="" disabled hidden>
            اختر اليوم
          </option>
          {dayOptions.map((d) => (
            <option key={d.idx} value={String(d.idx)}>
              {d.label}
            </option>
          ))}
        </Sel>
      </Field>
    </Modal>
  );
}

// ── Modal 3: إضافة راكب إضافي ─────────────────────────────────────
function AddPassengerModal({
  onClose,
  onConfirm,
  activeDays,
  direction,
  defaultDepartTime,
  defaultReturnTime,
  fromCoords,
  toCoords,
  customers,
  customersLoading,
  customersError,
  canAddClient,
  onAddClient,
}) {
  const { names: nationalityOptions, loading: nationalitiesLoading } = useNationalities(true);
  const [customerId, setCustomerId] = useState("");
  const [fullName, setFullName] = useState("");
  const [nationality, setNationality] = useState("");
  const [gender, setGender] = useState("ذكر");
  const [localDays, setLocalDays] = useState(activeDays || []);
  const [departTime, setDepartTime] = useState(defaultDepartTime || "");
  const [returnTime, setReturnTime] = useState(defaultReturnTime || "");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");

  const toggleDay = (d) => setLocalDays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));

  const handleCustomerSelect = (id) => {
    setCustomerId(id);
    const c = customers.find((x) => String(x.id) === String(id));
    if (c) {
      setFullName(c.name ?? c.full_name ?? "");
      setNationality(c.nationality ?? "");
      setGender(
        c.gender === "أنثى" || c.gender === "female"
          ? "أنثى"
          : c.gender === "طفل"
            ? "طفل"
            : "ذكر",
      );
    }
  };

  const handleConfirm = () => {
    if (!customerId) {
      setFormError("اختر العميل (الراكب) من القائمة");
      return;
    }
    if (!fullName.trim()) {
      setFormError("اسم الراكب مطلوب");
      return;
    }
    const dayIds = localDays.length ? localDays : activeDays;
    onConfirm({
      id: `extra-${Date.now()}`,
      customerId,
      fullName: fullName.trim(),
      nationality,
      gender,
      operationDays: mapOperationDays(dayIds),
      fromCoords,
      toCoords,
      departureTime: departTime || defaultDepartTime,
      returnTime: direction === "both" ? (returnTime || defaultReturnTime) : null,
      notes: note,
    });
  };

  return (
    <Modal
      title="إضافة راكب"
      sub="اختر عميلاً وأكمل بيانات الراكب الإضافي"
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={handleConfirm}
          className="w-full bg-[#c9a84c] hover:bg-[#b8973d] text-white text-sm font-semibold py-3 rounded-xl transition-colors"
        >
          إضافة راكب
        </button>
      }
    >
      {formError && (
        <p className="text-xs text-red-600 text-right">{formError}</p>
      )}
      <Field label="العميل (راكب إضافي) *">
        <CustomerSearchSelect
          customers={customers}
          value={customerId}
          onChange={handleCustomerSelect}
          loading={customersLoading}
          disabled={customersLoading}
          canAddClient={canAddClient}
          onAddClient={onAddClient}
        />
        {customersError && (
          <p className="text-[11px] text-red-600 text-right mt-1">{customersError}</p>
        )}
      </Field>
      <Field label="الاسم">
        <Input
          placeholder="ادخل الاسم"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          disabled={Boolean(customerId)}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="الجنسية">
          <OptionsSearchSelect
            value={nationality}
            onChange={setNationality}
            disabled={Boolean(customerId) || nationalitiesLoading}
            placeholder={nationalitiesLoading ? "جاري تحميل الجنسيات..." : "ابحث عن الجنسية..."}
            emptyLabel="اختر الجنسية"
            options={[
              ...(nationality && !nationalityOptions.includes(nationality)
                ? [{ value: nationality, label: nationality }]
                : []),
              ...nationalityOptions.map((n) => ({ value: n, label: n })),
            ]}
          />
        </Field>
        <Field label="الجنس">
          <Sel
            value={gender}
            onChange={(e) => setGender(e.target.value)}
            disabled={Boolean(customerId)}
          >
            <option value="ذكر">ذكر</option>
            <option value="أنثى">أنثى</option>
            <option value="طفل">طفل</option>
          </Sel>
        </Field>
      </div>
      {customerId && (
        <p className="text-[11px] text-gray-400 text-right">
          الاسم والجنسية والجنس من بيانات العميل المختار ولا يمكن تعديلهم هنا
        </p>
      )}

      <div className="space-y-2">
        <p className="text-xs font-semibold text-gray-600 text-right">أيام التشغيل *</p>
        <div className="flex gap-1.5 flex-wrap justify-end">
          {DAYS.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => toggleDay(d.id)}
              className={`flex flex-col items-center justify-center w-11 h-11 rounded-xl text-xs font-bold border transition-all ${localDays.includes(d.id) ? "bg-[#c9a84c] border-[#c9a84c] text-white" : "bg-white border-gray-200 text-gray-600 hover:border-[#c9a84c]"}`}
            >
              <span className="text-sm">{d.short}</span>
              <span className="text-[9px]">{d.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="وقت الانطلاق">
          <TimeInput value={departTime} onChange={setDepartTime} />
        </Field>
        {direction === "both" && (
          <Field label="وقت العودة">
            <TimeInput value={returnTime} onChange={setReturnTime} />
          </Field>
        )}
      </div>

      <Field label="ملاحظة">
        <textarea
          rows="2"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="ملاحظات الراكب"
          className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right resize-none placeholder-gray-300"
        />
      </Field>
    </Modal>
  );
}

// ── helpers: أيام التشغيل داخل فترة التاريخ ───────────────────────
const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const DAY_ID_TO_JS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

function parseLocalDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso).trim())) return null;
  const [y, m, d] = String(iso).trim().split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 12, 0, 0);
}

function formatDayRowLabel(date) {
  const jsDay = date.getDay();
  return `${DAY_NAMES[jsDay]} ${date.getDate()} ${date.toLocaleString("ar", { month: "long" })} ${date.getFullYear()}`;
}

/** كل تواريخ الفترة [من → إلى] التي توافق أيام التشغيل المختارة */
function getOperationDayRows(activeDayIds, dateFrom, dateTo) {
  const start = parseLocalDate(dateFrom);
  if (!start) return [];
  const end = parseLocalDate(dateTo) || start;
  const from = start <= end ? start : end;
  const to = start <= end ? end : start;

  const active = Array.isArray(activeDayIds) && activeDayIds.length
    ? new Set(activeDayIds)
    : new Set(Object.keys(DAY_ID_TO_JS));

  const result = [];
  const cur = new Date(from);
  while (cur <= to) {
    const jsDay = cur.getDay();
    const dayId = Object.keys(DAY_ID_TO_JS).find((k) => DAY_ID_TO_JS[k] === jsDay);
    if (dayId && active.has(dayId)) {
      result.push({
        date: new Date(cur),
        iso: `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`,
        label: formatDayRowLabel(cur),
      });
    }
    cur.setDate(cur.getDate() + 1);
  }
  return result;
}

/** توافق خلفي للاسم القديم */
function getActiveDaysInMonth(activeDayIds, dateFrom, dateTo) {
  return getOperationDayRows(activeDayIds, dateFrom, dateTo || dateFrom);
}

// ── Route fields (shared) ──────────────────────────────────────────
function RouteFields({ isBoth }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="مكان الانطلاق *">
          <div className="relative"><input placeholder="ادخل نقطة الانطلاق" className="w-full rounded-xl border border-gray-200 pr-3 pl-9 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right placeholder-gray-300" /><PinIcon /></div>
        </Field>
        <Field label="مكان الوصول *">
          <div className="relative"><input placeholder="ادخل نقطة الوصول" className="w-full rounded-xl border border-gray-200 pr-3 pl-9 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right placeholder-gray-300" /><PinIcon /></div>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="إحداثيات الانطلاق"><input placeholder="اضغط لاختيار من الخريطة" className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right placeholder-gray-300" /></Field>
        <Field label="إحداثيات الوصول"><input placeholder="اضغط لاختيار من الخريطة" className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right placeholder-gray-300" /></Field>
      </div>
    </div>
  );
}

// ── Time fields removed — الاستثناء انتقل لمواعيد الرحلة ───────────
function TimeFields() {
  return null;
}

// ── Dynamic schedule component ─────────────────────────────────────
// returns { routeSection, timeSection } — each is JSX or null
// For single+go (or single+both): route is standalone section, time is standalone section
// For multi: combined per-day cards
function useScheduleSections({
  passengers,
  routeType,
  direction,
  subType,
  activeDays,
  dateFrom,
  dateTo,
  useMap,
  sameTime,
  onToggleSameTime,
  onToggleUseMap,
  multiDayRoutes,
  onDayRouteChange,
  onOpenDayMap,
  onCopyDayRoute,
  onClearDayRoute,
}) {
  const isMulti = routeType === "multi";
  const isBoth  = direction === "both";

  if (!isMulti) {
    // single route — route and time are separate sections
    const routeContent = (
      <div className="space-y-4">
        <p className="text-xs text-gray-500 text-right">🔁 نقطة الانطلاق والنهاية</p>
        <Toggle on={useMap} onToggle={onToggleUseMap} label="تحديد الموقع من الخريطة" sub="يتم تحديد الموقع من خريطة جوجل" />
        <RouteFields isBoth={isBoth} />
      </div>
    );
    const timeContent = null;
    return { routeContent, timeContent, multiContent: null };
  }

  // أيام المسار = تواريخ الفترة المختارة ∩ أيام التشغيل
  const dayRows = getOperationDayRows(activeDays, dateFrom, dateTo);

  const multiContent = (
    <div className="space-y-4">
      {!dateFrom ? (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 text-right">
          اختاري «من تاريخ» و«إلى تاريخ» وأيام التشغيل أولاً عشان تظهر أيام المسار هنا
        </p>
      ) : dayRows.length === 0 ? (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 text-right">
          مفيش أيام مطابقة بين التاريخ وأيام التشغيل المختارة — عدّلي الفترة أو أيام التشغيل
        </p>
      ) : (
        <p className="text-xs text-gray-500 text-right">
          {sameTime
            ? `النمط الموحّد: عبّي اليوم الأول فقط — باقي الأيام (${Math.max(dayRows.length - 1, 0)}) تأخذ نفس المسار والوقت تلقائياً`
            : `اضغط على نقطة الانطلاق أو الوصول لفتح الخريطة لكل يوم (${dayRows.length} يوم حسب التاريخ)`}
        </p>
      )}
      <Toggle
        on={sameTime}
        onToggle={onToggleSameTime}
        label="استخدام نمط موحد لجميع الأيام"
        sub="نفس المسار والوقت لكل الأيام — يُؤخذ من اليوم الأول فقط"
      />
      {dayRows.map((row, i) => {
        const day = normalizeDayRoute(multiDayRoutes[i]);
        const template = normalizeDayRoute(multiDayRoutes[0]);
        const copyOptions = dayRows
          .map((r, idx) => ({ idx, label: r.label }))
          .filter((o) => o.idx < i);

        // نمط موحّد: باقي الأيام ملخص فقط بدون إدخال
        if (sameTime && i > 0) {
          const stop = template.stops[0];
          const place =
            stop?.fromCity && stop?.toCity
              ? `${stop.fromCity} ← ${stop.toCity}`
              : "بعد تعبئة اليوم الأول";
          return (
            <div key={row.iso || i} className="border border-dashed border-gray-200 rounded-xl px-4 py-3 bg-gray-50/50">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-gray-400 text-left truncate" dir="rtl">
                  يتبع نمط اليوم الأول — {place}
                  {template.departureTime ? ` · ${template.departureTime}` : ""}
                  {template.returnTime ? ` / ${template.returnTime}` : ""}
                </p>
                <p className="text-xs font-semibold text-gray-700 shrink-0">{row.label}</p>
              </div>
            </div>
          );
        }

        return (
          <DayRouteRow
            key={row.iso || i}
            label={row.label}
            isBoth={isBoth}
            stops={sameTime ? template.stops : day.stops}
            departureTime={sameTime ? template.departureTime : day.departureTime}
            returnTime={sameTime ? template.returnTime : day.returnTime}
            showTimes
            canCopy={!sameTime && i > 0}
            copyOptions={copyOptions}
            onStopsChange={(stops) => {
              if (sameTime) {
                onDayRouteChange(0, { ...template, stops }, { syncAll: true });
              } else {
                onDayRouteChange(i, { ...day, stops });
              }
            }}
            onTimeChange={(patch) => {
              if (sameTime) {
                onDayRouteChange(0, { ...template, ...patch }, { syncAll: true });
              } else {
                onDayRouteChange(i, { ...day, ...patch });
              }
            }}
            onCopyFromDay={(fromIdx) => onCopyDayRoute(i, fromIdx)}
            onClearCopy={() => onClearDayRoute(i)}
            onOpenMap={(stopIdx, type) => onOpenDayMap(sameTime ? 0 : i, stopIdx, type)}
          />
        );
      })}
    </div>
  );
  return { routeContent: null, timeContent: null, multiContent };
}

// ── Per-day route row ──────────────────────────────────────────────
function DayRouteRow({
  label,
  isBoth,
  stops,
  onStopsChange,
  onOpenMap,
  departureTime,
  returnTime,
  onTimeChange,
  onClearCopy,
  showTimes = true,
  canCopy = false,
  copyOptions = [],
  onCopyFromDay,
}) {
  const [showCopy, setShowCopy] = useState(false);
  const [hasCopied, setHasCopied] = useState(false);

  const addStop = () => onStopsChange([...stops, createEmptyStop()]);

  const updateStop = (stopIdx, patch) => {
    onStopsChange(stops.map((s, i) => (i === stopIdx ? { ...s, ...patch } : s)));
  };

  const handleCopyConfirm = (fromIdx) => {
    onCopyFromDay(fromIdx);
    setHasCopied(true);
  };

  const handleClearCopy = () => {
    onClearCopy?.();
    setHasCopied(false);
  };

  return (
    <div className="border border-gray-100 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between bg-gray-50/70 px-4 py-2.5">
        {canCopy ? (
          <div className="flex items-center gap-2">
            {hasCopied ? (
              <button
                type="button"
                onClick={handleClearCopy}
                className="text-xs text-gray-600 bg-white border border-gray-200 hover:border-red-200 hover:text-red-600 px-3 py-1.5 rounded-lg transition-colors"
              >
                إلغاء النسخ
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setShowCopy(true)}
              className="text-xs text-white bg-[#c9a84c] hover:bg-[#b8973d] px-3 py-1.5 rounded-lg transition-colors"
            >
              نسخ من يوم آخر
            </button>
          </div>
        ) : (
          <span />
        )}
        <p className="text-xs font-semibold text-gray-700">{label}</p>
      </div>
      <div className="p-4 space-y-3">
        {stops.map((stop, si) => (
          <div key={si} className="space-y-3">
            {si > 0 ? (
              <div className="flex items-center gap-3 py-2" role="separator">
                <div className="flex-1 border-t-2 border-gray-300" />
                <span className="text-[11px] font-semibold text-gray-500 shrink-0">محطة {si + 1}</span>
                <div className="flex-1 border-t-2 border-gray-300" />
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <Field label="مكان الانطلاق">
                <Input
                  placeholder="ادخل نقطة الانطلاق"
                  value={stop.fromCity}
                  onChange={(e) => updateStop(si, { fromCity: e.target.value })}
                />
              </Field>
              <Field label="مكان الوصول">
                <Input
                  placeholder="ادخل نقطة الوصول"
                  value={stop.toCity}
                  onChange={(e) => updateStop(si, { toCity: e.target.value })}
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="إحداثيات الانطلاق *">
                <MapPointButton
                  label={stop.fromLabel}
                  hasCoords={stop.fromCoords}
                  onClick={() => onOpenMap(si, "from")}
                  onCoords={(point) => {
                    const fromLabel = `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
                    updateStop(si, { fromCoords: point, fromLabel });
                  }}
                  placeholder="لينك خرائط أو إحداثيات…"
                />
              </Field>
              <Field label="إحداثيات الوصول *">
                <MapPointButton
                  label={stop.toLabel}
                  hasCoords={stop.toCoords}
                  onClick={() => onOpenMap(si, "to")}
                  onCoords={(point) => {
                    const toLabel = `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
                    updateStop(si, { toCoords: point, toLabel });
                  }}
                  placeholder="لينك خرائط أو إحداثيات…"
                />
              </Field>
            </div>
          </div>
        ))}
        {showTimes ? (
          isBoth ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="وقت العودة">
                <TimeInput
                  value={returnTime}
                  onChange={(v) => onTimeChange({ returnTime: v })}
                />
              </Field>
              <Field label="وقت الانطلاق">
                <TimeInput
                  value={departureTime}
                  onChange={(v) => onTimeChange({ departureTime: v })}
                />
              </Field>
            </div>
          ) : (
            <Field label="وقت الانطلاق">
              <TimeInput
                value={departureTime}
                onChange={(v) => onTimeChange({ departureTime: v })}
              />
            </Field>
          )
        ) : (
          <p className="text-[11px] text-gray-400 text-right">
            التوقيت موحّد من اليوم الأول
            {departureTime ? ` (${departureTime}${returnTime ? ` / ${returnTime}` : ""})` : ""}
          </p>
        )}
        <button type="button" onClick={addStop} className="flex items-center gap-1.5 border border-dashed border-gray-300 text-gray-500 text-xs px-3 py-2 rounded-xl hover:border-[#c9a84c] hover:text-[#c9a84c] transition-colors w-full justify-center">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
          إضافة محطة
        </button>
      </div>
      {showCopy && (
        <CopyScheduleModal
          onClose={() => setShowCopy(false)}
          dayOptions={copyOptions}
          onConfirm={handleCopyConfirm}
        />
      )}
    </div>
  );
}

// ── Passenger card (group+multi+both) ─────────────────────────────
function PassengerCard({ idx, activeDays, useMap, onToggleUseMap, sameTime, onToggleSameTime, onRemove }) {
  const [departTime, setDepartTime] = useState("");
  const [returnTime, setReturnTime] = useState("");
  const [notes, setNotes] = useState("");
  const [showException, setShowException] = useState(false);

  return (
    <div className="border border-gray-100 rounded-xl overflow-hidden">
      {/* Card header */}
      <div className="flex items-center justify-end gap-2 bg-[#faf7f0] px-4 py-3 border-b border-gray-100">
        <p className="text-xs font-bold text-gray-800">بيانات الراكب {idx + 1} (الأساسي)</p>
        <p className="text-[10px] text-gray-400">قم بإدخال بيانات الراكب بالكامل</p>
      </div>

      <div className="p-4 space-y-4">
        {/* Name + Phone */}
        <div className="grid grid-cols-2 gap-3">
          <Field label="الهاتف (خدمة العملاء)"><Input placeholder="ادخل الهاتف" /></Field>
          <Field label="الاسم (خدمة العملاء)"><Input placeholder="ادخل الاسم" /></Field>
        </div>

        {/* Classification + Gender */}
        <div className="grid grid-cols-2 gap-3">
          <Field label="جنس العميل">
            <Sel value="" onChange={() => {}} placeholder="اختر الجنس">
              <option value="ذكر">ذكر</option>
              <option value="أنثى">أنثى</option>
              <option value="طفل">طفل</option>
            </Sel>
          </Field>
          <Field label="تصنيف العميل">
            <Sel value="" onChange={() => {}} placeholder="اختر التصنيف">
              <option value="موظف">موظف</option>
              <option value="طالب">طالب</option>
            </Sel>
          </Field>
        </div>

        {/* Toggles */}
        <Toggle on={useMap} onToggle={onToggleUseMap} label="تحديد الموقع من الخريطة" sub="يتم تحديد الموقع من خريطة جوجل" />
        <Toggle on={sameTime} onToggle={onToggleSameTime} label="استخدام نمط موحد لجميع الأيام" sub="نفس التوقيت لكل أيام الأسبوع" />

        {/* Days */}
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-gray-600 text-right">أيام التشغيل *</p>
          <div className="flex gap-1.5 flex-wrap justify-end">
            {DAYS.map(d => (
              <button key={d.id} className={`flex flex-col items-center justify-center w-11 h-11 rounded-xl text-xs font-bold border transition-all ${activeDays.includes(d.id) ? "bg-[#c9a84c] border-[#c9a84c] text-white" : "bg-white border-gray-200 text-gray-600"}`}>
                <span className="text-sm">{d.short}</span>
                <span className="text-[9px]">{d.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Route — مكان أولاً ثم الإحداثيات */}
        <div className="grid grid-cols-2 gap-3">
          <Field label="مكان الانطلاق"><Input placeholder="ادخل نقطة الانطلاق" /></Field>
          <Field label="مكان الوصول"><Input placeholder="ادخل نقطة الوصول" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="نقطة الانطلاق *"><div className="relative"><input placeholder="الإحداثيات: 34.2145,2345" className="w-full rounded-xl border border-gray-200 pr-3 pl-9 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right placeholder-gray-300 text-xs" /><PinIcon /></div></Field>
          <Field label="نقطة الوصول *"><div className="relative"><input placeholder="الإحداثيات: 34.2145,2345" className="w-full rounded-xl border border-gray-200 pr-3 pl-9 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right placeholder-gray-300 text-xs" /><PinIcon /></div></Field>
        </div>

        {/* Times */}
        <div className="grid grid-cols-2 gap-3">
          <Field label="وقت العودة"><TimeInput value={returnTime} onChange={setReturnTime} /></Field>
          <Field label="وقت الانطلاق"><TimeInput value={departTime} onChange={setDepartTime} /></Field>
        </div>

        {/* Notes */}
        <Field label="إضافة ملاحظة">
          <textarea rows="2" placeholder="ادخل اي ملاحظات اضافية" value={notes} onChange={e => setNotes(e.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right resize-none placeholder-gray-300" />
        </Field>

        {/* Exception button */}
        <div className="flex justify-start">
          <button onClick={() => setShowException(true)} className="flex items-center gap-1.5 border border-[#c9a84c] text-[#c9a84c] text-xs px-3 py-1.5 rounded-lg hover:bg-amber-50 transition-colors">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
            إضافة استثناء
          </button>
        </div>
      </div>
      {showException && (
        <ExceptionModal
          dateFrom=""
          dateTo=""
          onClose={() => setShowException(false)}
          onConfirm={() => {}}
        />
      )}
    </div>
  );
}

// ── Extra passenger row (collapsed) ───────────────────────────────
function PassengerRow({ passenger, idx, onRemove }) {
  return (
    <div className="flex items-center justify-between bg-[#faf7f0] border border-gray-100 rounded-xl px-4 py-3">
      <button type="button" onClick={onRemove} className="text-xs text-red-500 hover:underline flex items-center gap-1">
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
        حذف
      </button>
      <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
        <span className="text-gray-400 text-xs">#{passenger.customerId}</span>
        {passenger.fullName || `راكب ${idx + 2}`}
        <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
      </div>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────
export default function NewTripFormPage() {
  const navigate = useNavigate();
  const permissions = usePermissions();
  const { can, canId } = permissions;
  const toast = useToast();
  const canCreate = can(PERMISSIONS.TRIPS_ADS_CREATE) || can(PERMISSIONS.TRIPS_CREATE);
  const canAddClient = typeof canId === "function" ? canId(API_PERM.ADD_CLIENT) : can(PERMISSIONS.CLIENTS_CREATE);
  const canAddBroker = typeof canId === "function" ? canId(API_PERM.BROKER_ADD) : false;
  const { names: nationalityOptions, loading: nationalitiesLoading } = useNationalities(true);

  const [tripCard,    setTripCard]    = useState("subscription");
  const [passengers,  setPassengers]  = useState("single");
  const [routeType,   setRouteType]   = useState("single");
  const [direction,   setDirection]   = useState("go");
  const [subType,     setSubType]     = useState("monthly");
  const [dateFrom,    setDateFrom]    = useState("");
  const [dateTo,      setDateTo]      = useState("");
  const [activeDays,  setActiveDays]  = useState(["sat", "sun", "mon"]);
  const toggleDay = d => setActiveDays(p => p.includes(d) ? p.filter(x => x !== d) : [...p, d]);

  const [useMap,      setUseMap]      = useState(true);
  const [sameTime,    setSameTime]    = useState(true);
  const [riderCount,  setRiderCount]  = useState("5");
  const [customers,   setCustomers]   = useState([]);
  const [customersLoading, setCustomersLoading] = useState(true);
  const [customersError, setCustomersError] = useState(null);
  const [customerId,  setCustomerId]  = useState("");
  const [showAddClient, setShowAddClient] = useState(false);
  const [clientName,  setClientName]  = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [nationality, setNationality] = useState("");
  const [clientType,  setClientType]  = useState("");
  const [clientGender,setClientGender]= useState("");
  const [fromCity,    setFromCity]    = useState("");
  const [toCity,      setToCity]      = useState("");
  const [departureTime, setDepartureTime] = useState("07:00");
  const [returnTime,    setReturnTime]    = useState("");
  const [showScheduleException, setShowScheduleException] = useState(false);
  const [tripExceptions, setTripExceptions] = useState([]);
  const [ourCommission,  setOurCommission]  = useState("");
  const [commissionManual, setCommissionManual] = useState(false);
  const [driverNat,   setDriverNat]   = useState("");
  const [driverGender,setDriverGender]= useState("");
  const [carSize,     setCarSize]     = useState("small");
  const [price,       setPrice]       = useState("");
  const [notes,       setNotes]       = useState("");

  const calcCommission15 = (priceVal) => {
    const n = Number(priceVal);
    if (!Number.isFinite(n) || n < 0) return "";
    return String(Math.round(n * 0.15 * 100) / 100);
  };

  const handlePriceChange = (e) => {
    const next = sanitizeEnglishDigits(e.target.value);
    setPrice(next);
    if (!commissionManual) setOurCommission(calcCommission15(next));
  };

  const handleCommissionChange = (e) => {
    setCommissionManual(true);
    setOurCommission(sanitizeEnglishDigits(e.target.value));
  };

  // ── Sales — الشخص الحالي فقط (منشئ الرحلة) ───────────────────
  const [salesList,   setSalesList]   = useState([]);
  const [selectedSales, setSelectedSales] = useState([]);
  const [currentSaleRecord, setCurrentSaleRecord] = useState(null);
  const salesSectionRef = useRef(null);

  // ── Broker (optional) ──────────────────────────────────────────
  const [brokers, setBrokers] = useState([]);
  const [brokersLoading, setBrokersLoading] = useState(true);
  const [brokerId, setBrokerId] = useState("");
  const [showAddBroker, setShowAddBroker] = useState(false);

  useEffect(() => {
    fetchSalesList()
      .then((list) => {
        setSalesList(list);
        const current = findCurrentSalesRecord(list);
        setCurrentSaleRecord(current ?? null);
        if (current?.id != null && current.id !== "") {
          setSelectedSales([current.id]);
        } else {
          setSelectedSales([]);
        }
      })
      .catch(() => {
        setSalesList([]);
        setCurrentSaleRecord(null);
        setSelectedSales([]);
      });
    fetchCustomersList()
      .then((list) => {
        setCustomers(list);
        setCustomersError(null);
      })
      .catch((err) => {
        setCustomers([]);
        setCustomersError(err.message || "فشل تحميل قائمة العملاء");
      })
      .finally(() => setCustomersLoading(false));
    fetchBrokers()
      .then(setBrokers)
      .catch(() => setBrokers([]))
      .finally(() => setBrokersLoading(false));
  }, []);

  const handleBrokerAdded = (saved) => {
    if (!saved?.id) return;
    setBrokers((prev) => {
      const exists = prev.some((b) => String(b.id) === String(saved.id));
      return exists ? prev : [saved, ...prev];
    });
    setBrokerId(String(saved.id));
  };

  const handleCustomerSelect = (id) => {
    setCustomerId(id);
    const c = customers.find((x) => String(x.id) === String(id));
    if (c) {
      setClientName(c.name ?? c.full_name ?? "");
      setClientPhone(normalizeSaudiPhoneForInputFiveStart(c.phone ?? ""));
      setNationality(c.nationality ?? "");
      setClientGender(c.gender === "أنثى" || c.gender === "female" ? "أنثى" : c.gender === "طفل" ? "طفل" : c.gender === "ذكر" || c.gender === "male" ? "ذكر" : "");
    }
  };

  const handleClientAdded = (created) => {
    if (!created?.id) return;
    setCustomers((prev) => {
      const exists = prev.some((c) => String(c.id) === String(created.id));
      return exists ? prev : [created, ...prev];
    });
    setCustomersError(null);
    setCustomerId(String(created.id));
    setClientName(created.name ?? created.full_name ?? "");
    setClientPhone(normalizeSaudiPhoneForInputFiveStart(created.phone ?? ""));
    setNationality(created.nationality ?? "");
    setClientGender(
      created.gender === "أنثى" || created.gender === "female"
        ? "أنثى"
        : created.gender === "طفل"
          ? "طفل"
          : created.gender === "ذكر" || created.gender === "male"
            ? "ذكر"
            : ""
    );
  };

  const phoneValidation = useMemo(() => validatePhoneTenDigitsFiveStart(clientPhone), [clientPhone]);
  const phoneInvalid = clientPhone.length > 0 && !phoneValidation.valid;

  // ── Map picker ─────────────────────────────────────────────────
  const [mapTarget, setMapTarget] = useState(null);
  const [fromCoords, setFromCoords] = useState(null);
  const [toCoords,   setToCoords]   = useState(null);
  const [fromLabel,  setFromLabel]  = useState("");
  const [toLabel,    setToLabel]    = useState("");
  const [multiDayRoutes, setMultiDayRoutes] = useState({});

  const handleDayRouteChange = useCallback((dayIdx, dayRoute, opts = {}) => {
    const next = normalizeDayRoute(dayRoute);
    setMultiDayRoutes((prev) => {
      const updated = { ...prev, [dayIdx]: next };
      if (opts.syncAll || (sameTime && dayIdx === 0)) {
        const dayCount = Object.keys(prev).length;
        // انسخ القالب لكل الأيام المعروفة + يوم واحد على الأقل
        const maxIdx = Math.max(dayCount - 1, dayIdx, 0);
        for (let i = 0; i <= maxIdx; i += 1) {
          if (i === dayIdx) continue;
          if (prev[i] != null || opts.syncAll) {
            updated[i] = cloneDayRoute(next);
          }
        }
      }
      return updated;
    });
  }, [sameTime]);

  const handleCopyDayRoute = useCallback((toIdx, fromIdx) => {
    setMultiDayRoutes((prev) => {
      const source = cloneDayRoute(prev[fromIdx] ?? createEmptyDayRoute());
      return { ...prev, [toIdx]: source };
    });
  }, []);

  const handleClearDayRoute = useCallback((dayIdx) => {
    setMultiDayRoutes((prev) => ({
      ...prev,
      [dayIdx]: createEmptyDayRoute(),
    }));
  }, []);

  const handleToggleSameTime = useCallback(() => {
    setSameTime((prev) => {
      const next = !prev;
      if (next) {
        setMultiDayRoutes((routes) => {
          const template = cloneDayRoute(routes[0] ?? createEmptyDayRoute());
          const updated = { ...routes, 0: template };
          const keys = new Set([
            ...Object.keys(routes).map(Number),
            ...Array.from({ length: 14 }, (_, i) => i),
          ]);
          keys.forEach((idx) => {
            if (idx === 0) return;
            if (routes[idx] != null) {
              updated[idx] = cloneDayRoute(template);
            }
          });
          return updated;
        });
      }
      return next;
    });
  }, []);

  const openDayMap = useCallback((dayIdx, stopIdx, type) => {
    setMapTarget({ scope: "day", dayIdx, stopIdx, type });
  }, []);

  const handleMapConfirm = (coords) => {
    const label = `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
    if (!mapTarget) return;

    if (mapTarget.scope === "day") {
      const { dayIdx, stopIdx, type } = mapTarget;
      setMultiDayRoutes((prev) => {
        const day = normalizeDayRoute(prev[dayIdx]);
        const dayStops = [...day.stops];
        while (dayStops.length <= stopIdx) dayStops.push(createEmptyStop());
        const patch =
          type === "from"
            ? { fromCoords: coords, fromLabel: label }
            : { toCoords: coords, toLabel: label };
        dayStops[stopIdx] = { ...dayStops[stopIdx], ...patch };
        const nextDay = { ...day, stops: dayStops };
        const updated = { ...prev, [dayIdx]: nextDay };
        // نمط موحّد: انسخ اليوم الأول لباقي الأيام بعد اختيار الخريطة
        if (sameTime && dayIdx === 0) {
          const template = cloneDayRoute(nextDay);
          Object.keys(prev).forEach((key) => {
            const idx = Number(key);
            if (idx === 0) return;
            updated[idx] = cloneDayRoute(template);
          });
        }
        return updated;
      });
    } else if (mapTarget === "from") {
      setFromCoords(coords);
      setFromLabel(label);
    } else {
      setToCoords(coords);
      setToLabel(label);
    }
    setMapTarget(null);
  };

  const mapModalTitle = !mapTarget
    ? "اختر الموقع"
    : mapTarget === "to" || mapTarget?.type === "to"
      ? "اختر نقطة الوصول"
      : "اختر نقطة الانطلاق";

  // ── Submit ─────────────────────────────────────────────────────
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  const handleSubmit = async () => {
    if (!customerId) {
      setSubmitError("اختر العميل (الراكب الأساسي) من القائمة");
      return;
    }
    if (!selectedSales.length) {
      setSubmitError("تعذر تحديد مسؤول المبيعات الحالي — سجّلي الخروج وادخلي تاني");
      salesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    // sales_ids إجباري زي Postman: ["abc4565s"] أو Firebase uid
    const salesIdsForApi = [
      ...new Set(
        selectedSales
          .map((id) => {
            const record = salesList.find((s) => String(s.id) === String(id));
            const fromUid = resolveSalesUidForApi(salesList, id);
            return String(record?.id ?? fromUid ?? id ?? "").trim();
          })
          .filter(Boolean),
      ),
    ];
    if (!salesIdsForApi.length) {
      setSubmitError("sales_ids مطلوب — اختر سيلز واحد على الأقل من مسؤولي المبيعات");
      salesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (passengers === "group") {
      const extraIds = additionalPassengers.map((p) => String(p.customerId));
      if (extraIds.includes(String(customerId))) {
        setSubmitError("الراكب الأساسي موجود أيضاً ضمن الركاب الإضافيين");
        return;
      }
      if (new Set(extraIds).size !== extraIds.length) {
        setSubmitError("لا يمكن إضافة نفس العميل أكثر من مرة كراكب إضافي");
        return;
      }
    }
    if (!phoneValidation.valid) {
      setSubmitError(phoneValidation.message || "أدخل رقم هاتف سعودي صحيح (9 أرقام)");
      return;
    }
    const priceNum = Number(sanitizeEnglishDigits(price));
    if (price !== "" && (!Number.isFinite(priceNum) || priceNum < 5)) {
      setSubmitError("السعر المقترح يجب أن يكون بالأرقام الإنجليزية ومن 5 فأكثر");
      return;
    }
    if (routeType === "multi") {
      const dayCount = getOperationDayRows(activeDays, dateFrom, dateTo).length;
      // نمط موحّد: يكفي تعبئة اليوم الأول فقط
      const daysToValidate = sameTime ? [0] : Array.from({ length: dayCount }, (_, i) => i);

      if (!dateFrom || dayCount === 0) {
        setSubmitError("اختاري من تاريخ وإلى تاريخ وأيام التشغيل بحيث يظهر يوم واحد على الأقل");
        return;
      }

      for (const i of daysToValidate) {
        const day = normalizeDayRoute(multiDayRoutes[i]);
        const stop = day.stops[0];
        if (!stop?.fromCoords || !stop?.toCoords) {
          setSubmitError(sameTime
            ? "حدد نقطة الانطلاق والوصول من الخريطة في اليوم الأول"
            : "حدد نقطة الانطلاق والوصول من الخريطة لكل يوم");
          return;
        }
        if (!stop.fromCity?.trim() || !stop.toCity?.trim()) {
          setSubmitError(sameTime
            ? "أدخل مكان الانطلاق والوصول في اليوم الأول"
            : "أدخل مكان الانطلاق والوصول لكل يوم");
          return;
        }
        if (!day.departureTime) {
          setSubmitError(sameTime
            ? "حدد وقت الانطلاق في اليوم الأول"
            : "حدد وقت الانطلاق لكل يوم");
          return;
        }
        if (direction === "both" && !day.returnTime) {
          setSubmitError(sameTime
            ? "حدد وقت العودة في اليوم الأول"
            : "حدد وقت العودة لكل يوم");
          return;
        }
      }
    } else {
      if (!fromCoords || !toCoords) {
        setSubmitError("حدد نقطة الانطلاق والوصول من الخريطة");
        return;
      }
      if (!fromCity.trim() || !toCity.trim()) {
        setSubmitError("أدخل اسم مكان الانطلاق والوصول");
        return;
      }
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const dayCount = getOperationDayRows(activeDays, dateFrom, dateTo).length;
      const firstDay = normalizeDayRoute(multiDayRoutes[0]);
      const firstMultiStop = firstDay.stops[0];
      const unifiedDepart = firstDay.departureTime || departureTime;
      const unifiedReturn = firstDay.returnTime || returnTime;

      // عند النمط الموحّد: انسخ مسار اليوم الأول لكل الأيام قبل الإرسال
      let routesForPayload = multiDayRoutes;
      if (routeType === "multi" && sameTime) {
        const template = cloneDayRoute(firstDay);
        routesForPayload = {};
        for (let i = 0; i < dayCount; i += 1) {
          routesForPayload[i] = cloneDayRoute(template);
        }
      }

      const payload = buildTripCreatePayload({
        passengers,
        routeType,
        direction,
        subType,
        activeDays,
        dateFrom,
        dateTo,
        departureTime: routeType === "multi" ? unifiedDepart : departureTime,
        returnTime: routeType === "multi" ? unifiedReturn : returnTime,
        riderCount,
        price,
        notes,
        fromCity: routeType === "multi" ? (firstMultiStop?.fromCity || fromCity) : fromCity,
        toCity: routeType === "multi" ? (firstMultiStop?.toCity || toCity) : toCity,
        fromCoords: routeType === "multi" ? firstMultiStop?.fromCoords : fromCoords,
        toCoords: routeType === "multi" ? firstMultiStop?.toCoords : toCoords,
        multiDayRoutes: routeType === "multi" ? routesForPayload : undefined,
        tripDaysCount: routeType === "multi" ? dayCount : undefined,
        selectedSales: salesIdsForApi,
        carSize,
        customerId,
        clientName,
        clientPhone: phoneValidation.normalized ?? clientPhone,
        nationality,
        clientGender,
        driverGender,
        driverNat,
        ourCommission,
        brokerId,
        extraPassengers: additionalPassengers,
        tripExceptions: tripExceptions.map(({ exception_date, departure_time, return_time, notes }) => ({
          exception_date,
          departure_time,
          return_time: return_time || "",
          notes: notes || "",
        })),
      });

      await createTripWithoutDriver(payload);
      navigate("/create-trip");
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const tripCards = [
    { id: "subscription", label: "رحلات اشتراك",  icon: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" },
    { id: "daily",        label: "رحلات يومية",   icon: "M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707" },
    { id: "shared",       label: "رحلات تشاركية", icon: "M17 20h5v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2h5M12 12a4 4 0 100-8 4 4 0 000 8z" },
    { id: "hourly",       label: "رحلات بالساعة", icon: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" },
  ];

  const { multiContent } = useScheduleSections({
    passengers, routeType, direction, subType, activeDays, dateFrom, dateTo,
    useMap, sameTime,
    onToggleUseMap: () => setUseMap(v => !v),
    onToggleSameTime: handleToggleSameTime,
    multiDayRoutes,
    onDayRouteChange: handleDayRouteChange,
    onOpenDayMap: openDayMap,
    onCopyDayRoute: handleCopyDayRoute,
    onClearDayRoute: handleClearDayRoute,
  });

  const isMultiRoute = routeType === "multi";

  const isGroup = passengers === "group";
  // جماعي + مسارات مختلفة + ذهاب وعودة → per-passenger section
  const isGroupMulti = isGroup && routeType === "multi" && direction === "both";

  // راكبون إضافيون (جماعي)
  const [additionalPassengers, setAdditionalPassengers] = useState([]);
  const [showAddPassenger, setShowAddPassenger] = useState(false);
  const addExtraPassenger = (passenger) => {
    setAdditionalPassengers((prev) => [...prev, passenger]);
    setShowAddPassenger(false);
  };
  const removeExtraPassenger = (id) => {
    setAdditionalPassengers((prev) => prev.filter((p) => p.id !== id));
  };

  useEffect(() => {
    if (passengers !== "group") setAdditionalPassengers([]);
  }, [passengers]);

  return (
    <div className="w-full space-y-4" dir="rtl">

      {/* Header */}
      <div className="bg-white rounded-xl px-5 py-3 border border-gray-200/60 shadow-sm flex items-center justify-between">
        <button onClick={() => navigate("/create-trip")} className="flex items-center gap-1.5 text-gray-500 hover:text-gray-800 text-sm">
          <svg className="w-4 h-4 rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
          العودة إلى الرحلات
        </button>
        <div className="text-right">
          <p className="text-base font-bold text-[#c9a84c]">إنشاء رحلة جديدة</p>
          <p className="text-xs text-gray-400">إضافة رحلة جديدة إلى قائمة الإعلانات</p>
        </div>
      </div>

      {/* Trip type cards */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <h2 className="text-sm font-bold text-gray-800 text-right mb-4">إنشاء رحلة جديدة</h2>
        <div className="grid grid-cols-4 gap-3">
          {tripCards.map(tc => (
            <button key={tc.id} onClick={() => setTripCard(tc.id)} className={`flex flex-col items-center justify-center gap-2 py-5 rounded-xl border-2 transition-all ${tripCard === tc.id ? "border-[#c9a84c] bg-gradient-to-b from-[#9C6402] to-[#E6C76A] text-white shadow-md" : "border-gray-200 bg-gray-50 text-gray-500 hover:border-[#c9a84c]"}`}>
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={tc.icon} /></svg>
              <span className="text-xs font-medium">{tc.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* تفاصيل الرحلة */}
      <Section title="تفاصيل الرحلة" sub="حد نوع الرحلة الجاهزها وطريقة الاشتراك بسهولة"
        icon={<svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>}>
        <div className="space-y-3">
          <p className="text-xs font-semibold text-gray-600 text-right">نوع المسار</p>
          <div className="grid grid-cols-2 gap-2">
            <Pill label="جماعي - عدة ركاب" active={passengers === "group"}  onClick={() => setPassengers("group")} />
            <Pill label="• فردي"            active={passengers === "single"} onClick={() => setPassengers("single")} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Pill label="مسارات مختلفة" active={routeType === "multi"}  onClick={() => setRouteType("multi")} />
            <Pill label="• مسار واحد"   active={routeType === "single"} onClick={() => setRouteType("single")} />
          </div>
          <p className="text-xs font-semibold text-gray-600 text-right">اتجاه المسار</p>
          <div className="grid grid-cols-2 gap-2">
            <Pill label="ذهاب وعودة" active={direction === "both"} onClick={() => setDirection("both")} />
            <Pill label="• ذهاب فقط"  active={direction === "go"}   onClick={() => setDirection("go")} />
          </div>
          <p className="text-xs font-semibold text-gray-600 text-right">نوع الاشتراك</p>
          <div className="grid grid-cols-2 gap-2">
            <Pill label="مخصص"  active={subType === "custom"}  onClick={() => setSubType("custom")} />
            <Pill label="• شهري" active={subType === "monthly"} onClick={() => setSubType("monthly")} />
          </div>
        </div>
      </Section>

      {/* مسؤول المبيعات — منشئ الرحلة فقط */}
      <div ref={salesSectionRef}>
        <Section
          title="مسؤول المبيعات *"
          sub="يُسجَّل تلقائياً باسم من ينشئ الرحلة"
          icon={<svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2h5M12 12a4 4 0 100-8 4 4 0 000 8z" /></svg>}
        >
          <div className="space-y-2">
            {salesList.length === 0 && !currentSaleRecord && (
              <p className="text-xs text-gray-400 text-center py-2">جاري التحميل...</p>
            )}
            {currentSaleRecord ? (
              <div className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-[#c9a84c] bg-amber-50 ring-1 ring-[#c9a84c] text-right">
                <div className="w-5 h-5 rounded-full border-2 border-[#c9a84c] bg-[#c9a84c] flex items-center justify-center shrink-0">
                  <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                </div>
                <div className="flex-1 px-3 text-right">
                  <p className="text-sm font-medium text-gray-800">{currentSaleRecord.name}</p>
                  <p className="text-xs text-gray-400" dir="ltr">{currentSaleRecord.phone}</p>
                  <p className="text-[10px] text-[#9C6402] mt-0.5">منشئ الرحلة — مسجّل تلقائياً</p>
                </div>
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 bg-[#c9a84c] text-white">
                  {currentSaleRecord.name?.charAt(0)}
                </div>
              </div>
            ) : salesList.length > 0 ? (
              <p className="text-[11px] text-red-600 text-right font-medium">
                تعذر تحديد حسابك ضمن مسؤولي المبيعات — سجّلي الخروج وادخلي تاني
              </p>
            ) : null}
          </div>
        </Section>
      </div>

      {/* مواعيد الرحلة */}
      <Section title="مواعيد الرحلة" sub="اختر الفترة والأيام لتحديد جدول الرحلة"
        icon={<svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>}>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="من تاريخ"><DateInput value={dateFrom} onChange={setDateFrom} /></Field>
            <Field label="إلى تاريخ"><DateInput value={dateTo} onChange={setDateTo} /></Field>
          </div>
          <p className="text-xs font-semibold text-gray-600 text-right">أيام التشغيل *</p>
          <div className="flex gap-2 flex-wrap justify-end">
            {DAYS.map(d => <DayBtn key={d.id} label={d.label} short={d.short} active={activeDays.includes(d.id)} onClick={() => toggleDay(d.id)} />)}
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <Field label="وقت الانطلاق *">
              <TimeInput value={departureTime} onChange={setDepartureTime} />
            </Field>
            <Field label="وقت العودة *">
              <TimeInput value={returnTime} onChange={setReturnTime} />
            </Field>
          </div>
          <div className="pt-1 space-y-2">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowScheduleException(true)}
                className="flex items-center gap-1.5 border border-[#c9a84c] text-[#c9a84c] text-xs px-3 py-1.5 rounded-lg hover:bg-amber-50 transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                إضافة استثناء
              </button>
              <div className="text-right">
                <p className="text-xs font-semibold text-gray-700">استثناء الجدول الزمني</p>
                <p className="text-[10px] text-gray-400">اختاري أيام الأسبوع — تتحول لتواريخ الرحلة</p>
              </div>
            </div>
            {tripExceptions.length > 0 && (
              <ul className="space-y-1.5">
                {tripExceptions.map((ex, idx) => (
                  <li
                    key={`${ex.exception_date}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-100 bg-amber-50/60 px-3 py-2 text-right"
                  >
                    <button
                      type="button"
                      onClick={() => setTripExceptions((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[10px] text-red-500 hover:underline shrink-0"
                    >
                      حذف
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-gray-800 truncate">
                        {ex._label || ex.exception_date}
                      </p>
                      <p className="text-[10px] text-gray-500" dir="ltr">
                        {ex.departure_time}
                        {ex.return_time ? ` → ${ex.return_time}` : ""}
                        {" · "}
                        {ex.exception_date}
                      </p>
                      {ex.notes ? (
                        <p className="text-[10px] text-gray-400 mt-0.5 truncate">{ex.notes}</p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Section>

      {/* مسار الرحلة — مسار واحد فقط */}
      {!isGroupMulti && !isMultiRoute && (
        <Section title="مسار الرحلة" sub="حد نقطة الانطلاق والوصول بسهولة"
          icon={<svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /></svg>}>
          <div className="space-y-3">
            <p className="text-xs text-gray-500 text-right">🔁 نقطة الانطلاق والنهاية</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="مكان الانطلاق *">
                <Input placeholder="مثال: الرياض" value={fromCity} onChange={(e) => setFromCity(e.target.value)} />
              </Field>
              <Field label="مكان الوصول *">
                <Input placeholder="مثال: المدينة" value={toCity} onChange={(e) => setToCity(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="إحداثيات الانطلاق *">
                <MapPointButton
                  label={fromLabel}
                  hasCoords={fromCoords}
                  onClick={() => setMapTarget("from")}
                  onCoords={(point) => {
                    setFromCoords(point);
                    setFromLabel(`${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`);
                  }}
                  placeholder="لينك خرائط أو إحداثيات…"
                />
              </Field>
              <Field label="إحداثيات الوصول *">
                <MapPointButton
                  label={toLabel}
                  hasCoords={toCoords}
                  onClick={() => setMapTarget("to")}
                  onCoords={(point) => {
                    setToCoords(point);
                    setToLabel(`${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`);
                  }}
                  placeholder="لينك خرائط أو إحداثيات…"
                />
              </Field>
            </div>
          </div>
        </Section>
      )}

      {/* أوقات ومسارات الرحلة — multi route فقط (قسم أوقات الرحلة المنفصل أُزيل) */}
      {!isGroupMulti && multiContent && (
        <Section title="مسارات الرحلة" sub="حد مسار كل يوم بسهولة"
          icon={<svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /></svg>}>
          {multiContent}
        </Section>
      )}

      {/* ═══ جماعي + مسارات مختلفة + ذهاب وعودة → بيانات الركاب ═══ */}
      {isGroupMulti && (
        <Section
          title="بيانات الركاب"
          sub="حد مواعيد ونقطة انطلاق كل راكب"
          icon={<svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2h5M12 12a4 4 0 100-8 4 4 0 000 8z" /></svg>}
        >
          <div className="space-y-4">
            {/* Add passenger button */}
            <div className="flex justify-start">
              <button type="button" onClick={() => setShowAddPassenger(true)} className="flex items-center gap-1.5 bg-[#c9a84c] hover:bg-[#b8973d] text-white text-xs font-medium px-3 py-2 rounded-xl transition-colors">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                إضافة راكب
              </button>
            </div>

            {/* Passenger 1 (main form) */}
            <PassengerCard
              idx={0}
              activeDays={activeDays}
              useMap={useMap}
              onToggleUseMap={() => setUseMap(v => !v)}
              sameTime={sameTime}
              onToggleSameTime={() => setSameTime(v => !v)}
              onRemove={null}
            />

            {/* Extra passengers (collapsed rows) */}
            {additionalPassengers.map((p, i) => (
              <PassengerRow
                key={p.id}
                passenger={p}
                idx={i}
                onRemove={() => removeExtraPassenger(p.id)}
              />
            ))}
          </div>
        </Section>
      )}

      {/* بيانات العميل — NOT group+multi+both */}
      {!isGroupMulti && (
        <Section title="بيانات العميل" sub="معلومات العميل الأساسية"
          icon={<svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>}>
          <div className="space-y-3">
            <Field label="الراكب الأساسي (من العملاء) *">
              <CustomerSearchSelect
                customers={customers}
                value={customerId}
                onChange={handleCustomerSelect}
                loading={customersLoading}
                disabled={customersLoading}
                canAddClient={canAddClient}
                onAddClient={() => setShowAddClient(true)}
              />
              {customersError && (
                <p className="text-[11px] text-red-600 text-right mt-1">{customersError}</p>
              )}
              {!customersLoading && !customersError && customers.length === 0 && (
                <p className="text-[11px] text-amber-700 text-right mt-1">لا توجد عملاء — ابحث واضغط «إضافة عميل» لإنشاء عميل جديد.</p>
              )}
            </Field>
            {isGroup && (
              <Field label="عدد الركاب">
                <Sel value={riderCount} onChange={e => setRiderCount(e.target.value)}>
                  {["2","3","4","5","6","7","8","9","10"].map(n => <option key={n} value={n}>{n}</option>)}
                </Sel>
              </Field>
            )}
            {isGroup && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddPassenger(true)}
                    className="flex items-center gap-1.5 border border-[#c9a84c] text-[#c9a84c] text-xs font-medium px-3 py-2 rounded-xl hover:bg-amber-50 transition-colors"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                    إضافة راكب إضافي
                  </button>
                  <p className="text-xs text-gray-500">راكبون إضافيون ({additionalPassengers.length})</p>
                </div>
                {additionalPassengers.map((p, i) => (
                  <PassengerRow
                    key={p.id}
                    passenger={p}
                    idx={i}
                    onRemove={() => removeExtraPassenger(p.id)}
                  />
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="الهاتف *">
                <SaudiPhoneInput
                  value={clientPhone}
                  onChange={setClientPhone}
                  disabled={Boolean(customerId)}
                  invalid={phoneInvalid}
                  hint={
                    customerId
                      ? "من بيانات العميل المختار"
                      : phoneInvalid
                        ? phoneValidation.message
                        : clientPhone.length > 0
                          ? "9 أرقام تبدأ بـ 5 — مثال: 5xxxxxxxx"
                          : "كود السعودية +966 — 9 أرقام تبدأ بـ 5"
                  }
                />
              </Field>
              <Field label="الاسم">
                <Input
                  placeholder="ادخل الاسم"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  disabled={Boolean(customerId)}
                />
              </Field>
            </div>
            <Field label="الجنسية">
              <OptionsSearchSelect
                value={nationality}
                onChange={setNationality}
                placeholder={nationalitiesLoading ? "جاري تحميل الجنسيات..." : "ابحث عن الجنسية..."}
                disabled={Boolean(customerId) || nationalitiesLoading}
                emptyLabel="اختر الجنسية"
                options={[
                  ...(nationality && !nationalityOptions.includes(nationality)
                    ? [{ value: nationality, label: nationality }]
                    : []),
                  ...nationalityOptions.map((n) => ({ value: n, label: n })),
                ]}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="جنس العميل">
                <Sel
                  value={clientGender}
                  onChange={(e) => setClientGender(e.target.value)}
                  placeholder="اختر الجنس"
                  disabled={Boolean(customerId)}
                >
                  <option value="ذكر">ذكر</option>
                  <option value="أنثى">أنثى</option>
                  <option value="طفل">طفل</option>
                </Sel>
              </Field>
              <Field label="تصنيف العميل">
                <Sel value={clientType} onChange={(e) => setClientType(e.target.value)} placeholder="اختر التصنيف">
                  <option value="موظف">موظف</option>
                  <option value="طالب">طالب</option>
                </Sel>
              </Field>
            </div>
            {customerId && (
              <p className="text-[11px] text-gray-400 text-right">
                الاسم والهاتف والجنسية والجنس من بيانات العميل المختار ولا يمكن تعديلهم هنا
              </p>
            )}
          </div>
        </Section>
      )}

      {/* تفاصيل الرحلة والمركبة */}
      <Section title="تفاصيل الرحلة والمركبة" sub="نظرة عامة على الرحلة"
        icon={<svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 5H4m0 0l4 4m-4-4l4-4" /></svg>}>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="نوع جنس السائق المطلوب (اختياري)">
              <OptionsSearchSelect
                value={driverGender}
                onChange={setDriverGender}
                placeholder="اختر الجنس"
                emptyLabel="اختر الجنس"
                options={[
                  { value: "ذكر", label: "ذكر" },
                  { value: "أنثى", label: "أنثى" },
                  { value: "غير محدد", label: "غير محدد" },
                ]}
              />
            </Field>
            <Field label="جنسية السائق المقترحة (اختياري)">
              <OptionsSearchSelect
                value={driverNat}
                onChange={setDriverNat}
                placeholder={nationalitiesLoading ? "جاري تحميل الجنسيات..." : "ابحث عن الجنسية..."}
                disabled={nationalitiesLoading}
                emptyLabel="اختر الجنسية"
                options={[
                  ...(driverNat && !nationalityOptions.includes(driverNat)
                    ? [{ value: driverNat, label: driverNat }]
                    : []),
                  ...nationalityOptions.map((n) => ({ value: n, label: n })),
                ]}
              />
            </Field>
          </div>
          <Field label="حجم السيارة المطلوب">
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "small", label: "صغيرة (4 ركاب)" },
                { id: "medium", label: "متوسطة (5-6 ركاب)" },
                { id: "large", label: "كبيرة (7+ ركاب)" },
              ].map((c) => (
                <button key={c.id} type="button" onClick={() => setCarSize(c.id)} className={`py-2.5 rounded-xl text-xs font-medium border transition-all ${carSize === c.id ? "border-[#c9a84c] bg-amber-50 text-[#c9a84c]" : "border-gray-200 bg-white text-gray-600 hover:border-[#c9a84c]"}`}>{c.label}</button>
              ))}
            </div>
          </Field>
          <Field label="السعر المقترح للرحلة">
            <Input
              placeholder="ادخل السعر (من 5 فأكثر)"
              value={price}
              onChange={handlePriceChange}
              type="text"
              inputMode="decimal"
              dir="ltr"
              className="text-left"
            />
            <p className="text-[11px] text-gray-400 text-right mt-1">أرقام إنجليزية فقط — الحد الأدنى 5</p>
          </Field>
          <Field label="عمولتنا (15%)">
            <Input
              placeholder="تُحسب تلقائياً"
              value={ourCommission}
              onChange={handleCommissionChange}
              type="text"
              inputMode="decimal"
              dir="ltr"
              className="text-left"
            />
          </Field>
          <Field label="ملحوظات الرحلة"><textarea rows="3" placeholder="ادخل اي ملاحظات اضافية" value={notes} onChange={e => setNotes(e.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right resize-none placeholder-gray-300" /></Field>
        </div>
      </Section>

      {/* الوسيط */}
      <Section title="الوسيط" sub="اختياري — اختر وسيطاً أو أضف جديداً" allowOverflow
        icon={<svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" /></svg>}>
        <Field label="وسيط">
          <BrokerSearchSelect
            brokers={brokers}
            value={brokerId}
            onChange={setBrokerId}
            loading={brokersLoading}
            canAddBroker={canAddBroker}
            onAddBroker={() => setShowAddBroker(true)}
          />
        </Field>
        {!brokersLoading && brokers.length === 0 && (
          <p className="text-[11px] text-gray-400 text-right mt-2">
            لا يوجد وسطاء — ابحثي واكتبي اسمًا وسيظهر زر «إضافة وسيط» لو مفيش نتائج.
          </p>
        )}
      </Section>

      {/* Error message */}
      {submitError && (
        <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3 text-right">
          {submitError}
        </div>
      )}

      <button
        type="button"
        onClick={handleSubmit}
        disabled={submitting || !canCreate || !selectedSales.length}
        className="w-full bg-[#4a4644] text-white font-bold py-4 rounded-2xl hover:bg-black transition-colors text-sm disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {submitting
          ? "جاري الإنشاء..."
          : !selectedSales.length
            ? "تعذر تحديد حسابك — سجّلي الدخول تاني"
            : "إنشاء رحله"}
      </button>

      {showScheduleException && (
        <ExceptionModal
          dateFrom={dateFrom}
          dateTo={dateTo}
          onClose={() => setShowScheduleException(false)}
          onConfirm={(items) => {
            setTripExceptions((prev) => {
              const byDate = new Map(prev.map((e) => [e.exception_date, e]));
              for (const item of items) byDate.set(item.exception_date, item);
              return [...byDate.values()].sort((a, b) => String(a.exception_date).localeCompare(String(b.exception_date)));
            });
          }}
        />
      )}

      {/* Map Picker Modal */}
      {mapTarget && (
        <MapPickerModal
          title={mapModalTitle}
          onClose={() => setMapTarget(null)}
          onConfirm={handleMapConfirm}
          initialPoint={
            mapTarget === "from"
              ? fromCoords
              : mapTarget === "to"
                ? toCoords
                : mapTarget?.scope === "day"
                  ? (() => {
                      const day = normalizeDayRoute(multiDayRoutes[mapTarget.dayIdx]);
                      const stop = day.stops[mapTarget.stopIdx];
                      return mapTarget.type === "from" ? stop?.fromCoords : stop?.toCoords;
                    })()
                  : null
          }
        />
      )}

      {/* Modals */}
      {showAddPassenger && (
        <AddPassengerModal
          activeDays={activeDays}
          direction={direction}
          defaultDepartTime={departureTime}
          defaultReturnTime={returnTime}
          fromCoords={fromCoords}
          toCoords={toCoords}
          customers={customers}
          customersLoading={customersLoading}
          customersError={customersError}
          canAddClient={canAddClient}
          onAddClient={() => setShowAddClient(true)}
          onClose={() => setShowAddPassenger(false)}
          onConfirm={addExtraPassenger}
        />
      )}

      <AddClientModal
        isOpen={showAddClient}
        onClose={() => setShowAddClient(false)}
        onSuccess={handleClientAdded}
      />

      <BrokerFormModal
        isOpen={showAddBroker}
        onClose={() => setShowAddBroker(false)}
        brokerData={null}
        onSaved={handleBrokerAdded}
        onToast={(t, m) => toast[t](m)}
      />
    </div>
  );
}
