import { useState, useEffect, useCallback, useMemo } from "react";
import { Plus, Eye, Edit2, MapPin, Calendar } from "lucide-react";
import AddPaymentModal from "../AddPaymentModal";
import EditOfferedTripModal from "../EditOfferedTripModal";
import TripDetailModal from "../TripDetailModal";
import { fetchTripDetailsById } from "../../services/tripService.js";
import {
  fetchDriverViolations,
  getViolationDate,
  getViolationSalesName,
  isNoteRecord,
  isViolationRecord,
  normalizeViolationType,
} from "../../services/driverViolationsService.js";
import {
  DRIVER_IMAGE_FIELDS,
  normalizeMediaUrl,
  normalizeDriverMedia,
  getDriverAvatarUrl,
} from "../../lib/driverMedia";
import { statusButtonClass, isSameDriverStatus, resolveDriverStatusId } from "../../lib/driverStatuses";
import { getDriverBankingData } from "../../lib/driverBanking.js";
import { isTripCommissionFullyPaid } from "../../lib/tripFormUtils.js";
import { usePermissions } from "../../hooks/usePermissions.js";
import { PERMISSIONS } from "../../lib/permissions.js";
import { exportToExcel } from "../../lib/exportExcel.js";
import ExportColumnsModal from "../ExportColumnsModal.jsx";
import ColVisibilityToggle from "../ui/ColVisibilityToggle.jsx";
import DriverWalletWithdrawModal from "./DriverWalletWithdrawModal.jsx";
import { fetchSalesList, buildSalesNameByKey } from "../../services/salesService.js";
import { fetchPlatformAccounts } from "../../services/platformAccountsService.js";
import {
  buildPlatformAccountNameById,
  resolveActivityLogActorDisplay,
} from "../../lib/activityLogActor.js";
import ActivityLogActorMeta from "../activity/ActivityLogActorMeta.jsx";
import { fetchDriverPaymentsReport } from "../../services/driverPaymentsReportService.js";
import { tripStatusDisplayBadge, isCancelledTrip } from "../../lib/tripWithoutStatus.js";

const BASE = "https://drivo1.elmoroj.com/api";

/* ─── DateRangeFilter — مكوّن مشترك لفلتر نطاق التاريخ ─── */
function DateRangeFilter({ dateFrom, dateTo, onDateFromChange, onDateToChange, onClear }) {
  const hasFilter = dateFrom || dateTo;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1">
        <label className="text-[11px] text-gray-400">من</label>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => onDateFromChange(e.target.value)}
          className="h-8 border border-gray-200 rounded-lg px-2 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#c9a84c]/30 bg-white cursor-pointer"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-[11px] text-gray-400">إلى</label>
        <input
          type="date"
          value={dateTo}
          onChange={(e) => onDateToChange(e.target.value)}
          min={dateFrom || undefined}
          className="h-8 border border-gray-200 rounded-lg px-2 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#c9a84c]/30 bg-white cursor-pointer"
        />
      </div>
      {hasFilter && (
        <button
          type="button"
          onClick={onClear}
          className="h-8 px-2.5 rounded-lg border border-red-200 text-red-400 text-[11px] font-bold hover:bg-red-50 transition-colors self-end"
        >
          مسح
        </button>
      )}
    </div>
  );
}

/* ─── تعريف أعمدة التصدير لكل تاب ─── */

const DRIVER_TRIPS_COLS = [
  { key: "tripId",       label: "رقم الرحلة" },
  { key: "status",       label: "الحالة" },
  { key: "subType",      label: "نوع الاشتراك" },
  { key: "from",         label: "من" },
  { key: "to",           label: "إلى" },
  { key: "region",       label: "المنطقة" },
  { key: "dateFrom",     label: "تاريخ البدء" },
  { key: "dateTo",       label: "تاريخ الانتهاء" },
  { key: "customerName", label: "العميل" },
  { key: "customerPhone",label: "هاتف العميل" },
  { key: "salesName",    label: "الموظف" },
  { key: "total",        label: "السعر الإجمالي (ر.س)" },
  { key: "commission",   label: "العمولة (ر.س)" },
  { key: "remaining",    label: "المتبقي (ر.س)" },
];

const DRIVER_FINANCIALS_COLS = [
  { key: "tripId",     label: "رقم الرحلة" },
  { key: "date",       label: "التاريخ" },
  { key: "status",     label: "الحالة" },
  { key: "total",      label: "سعر الرحلة (ر.س)" },
  { key: "paid",       label: "المدفوع (ر.س)" },
  { key: "payments",   label: "عدد الدفعات" },
  { key: "remaining",  label: "المتبقي (ر.س)" },
  { key: "commission", label: "عمولتنا (ر.س)" },
];

const DRIVER_FIN_CHANGES_COLS = [
  { key: "action",     label: "نوع التغيير" },
  { key: "detail",     label: "التفاصيل" },
  { key: "date",       label: "التاريخ" },
  { key: "tripId",     label: "رقم الرحلة" },
  { key: "approvedBy", label: "اعتمدها" },
];

const DRIVER_ACTIVITY_COLS = [
  { key: "action",      label: "نوع التغيير" },
  { key: "title",       label: "العنوان" },
  { key: "description", label: "الوصف" },
  { key: "date",        label: "التاريخ" },
  { key: "tripId",      label: "رقم الرحلة" },
  { key: "byName",      label: "بواسطة" },
  { key: "accountName", label: "الأكونت" },
];

const DRIVER_VIOLATIONS_COLS = [
  { key: "type",    label: "النوع" },
  { key: "message", label: "الرسالة" },
  { key: "date",    label: "التاريخ" },
  { key: "sales",   label: "بواسطة" },
];

function mkRow(full, keys, labelMap) {
  const row = {};
  for (const k of keys) row[labelMap[k] ?? k] = full[k] ?? "";
  return row;
}

const fmtMoney = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("ar-SA") : "0";
};

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("ar-EG") : "—");

const fmtTripDate = (d) => {
  if (!d) return "—";
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getDate()}-${date.getMonth() + 1}-${date.getFullYear()}`;
};

function getPageNumbers(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, 2, 3, total, current, current - 1, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const result = [];
  let prev = 0;
  for (const p of sorted) {
    if (p - prev > 1) result.push("…");
    result.push(p);
    prev = p;
  }
  return result;
}

function genderLabel(gender) {
  if (gender === "male" || gender === "ذكر") return "ذكر";
  if (gender === "female" || gender === "أنثى") return "أنثى";
  return gender || "—";
}

function DriverImage({ src, alt, className }) {
  const [failed, setFailed] = useState(false);
  const [currentSrc, setCurrentSrc] = useState("");

  useEffect(() => {
    setFailed(false);
    setCurrentSrc(normalizeMediaUrl(src));
  }, [src]);

  if (!currentSrc || failed) {
    return (
      <div className={`bg-gray-100 text-gray-400 flex items-center justify-center text-xs ${className || ""}`}>
        لا توجد صورة
      </div>
    );
  }

  return (
    <img
      src={currentSrc}
      alt={alt || ""}
      className={className}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => {
        if (currentSrc.startsWith("https://")) {
          setCurrentSrc(currentSrc.replace(/^https:/, "http:"));
          return;
        }
        setFailed(true);
      }}
    />
  );
}

function DriverDocumentsGrid({ driver }) {
  const items = DRIVER_IMAGE_FIELDS
    .map(([label, key]) => ({ label, url: normalizeMediaUrl(driver?.[key]) }))
    .filter((item) => item.url);

  if (!items.length) {
    return <p className="text-center text-sm text-gray-400 py-4">لا توجد وثائق مرفوعة</p>;
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      {items.map(({ label, url }) => (
        <div key={label} className="space-y-1">
          <p className="text-xs text-gray-400 text-right">{label}</p>
          <a href={url} target="_blank" rel="noreferrer">
            <DriverImage src={url} alt={label} className="w-full h-24 object-cover rounded-xl" />
          </a>
        </div>
      ))}
    </div>
  );
}

const TRIP_STATUS = {
  completed: { label: "تمت", cls: "bg-green-600 text-white", cardCls: "text-green-600", key: "completed" },
  in_progress: { label: "نشط", cls: "bg-blue-600 text-white", cardCls: "text-blue-600", key: "in_progress" },
  progress: { label: "نشط", cls: "bg-blue-600 text-white", cardCls: "text-blue-600", key: "in_progress" },
  active: { label: "نشط", cls: "bg-blue-600 text-white", cardCls: "text-blue-600", key: "in_progress" },
  terminated: { label: "متكنسلة", cls: "bg-rose-700 text-white", cardCls: "text-rose-700", key: "terminated" },
  cancelled: { label: "ملغية", cls: "bg-red-600 text-white", cardCls: "text-red-600", key: "cancelled" },
  متكنسلة: { label: "متكنسلة", cls: "bg-rose-700 text-white", cardCls: "text-rose-700", key: "terminated" },
  knsl: { label: "متكنسلة", cls: "bg-rose-700 text-white", cardCls: "text-rose-700", key: "terminated" },
  كنسل: { label: "متكنسلة", cls: "bg-rose-700 text-white", cardCls: "text-rose-700", key: "terminated" },
  cancel: { label: "ملغية", cls: "bg-red-600 text-white", cardCls: "text-red-600", key: "cancelled" },
  on_hold: { label: "معلقة", cls: "bg-amber-600 text-white", cardCls: "text-amber-600", key: "on_hold" },
  pending: { label: "نشط", cls: "bg-blue-600 text-white", cardCls: "text-blue-600", key: "in_progress" },
  offered: { label: "—", cls: "bg-gray-300 text-gray-700", cardCls: "text-gray-600", key: "offered" },
  تم: { label: "تمت", cls: "bg-green-600 text-white", cardCls: "text-green-600", key: "completed" },
  تمت: { label: "تمت", cls: "bg-green-600 text-white", cardCls: "text-green-600", key: "completed" },
  "قيد التنفيذ": { label: "نشط", cls: "bg-blue-600 text-white", cardCls: "text-blue-600", key: "in_progress" },
  نشط: { label: "نشط", cls: "bg-blue-600 text-white", cardCls: "text-blue-600", key: "in_progress" },
  ملغاة: { label: "ملغية", cls: "bg-red-600 text-white", cardCls: "text-red-600", key: "cancelled" },
  ملغية: { label: "ملغية", cls: "bg-red-600 text-white", cardCls: "text-red-600", key: "cancelled" },
  معلقة: { label: "معلقة", cls: "bg-amber-600 text-white", cardCls: "text-amber-600", key: "on_hold" },
  معروضة: { label: "—", cls: "bg-gray-300 text-gray-700", cardCls: "text-gray-600", key: "offered" },
};

const STATUS_SUMMARY_ORDER = [
  { key: "completed", label: "تمت", cardCls: "text-green-600" },
  { key: "cancelled", label: "ملغية", cardCls: "text-red-600" },
  { key: "terminated", label: "متكنسلة", cardCls: "text-rose-700" },
  { key: "in_progress", label: "نشط", cardCls: "text-blue-600" },
  { key: "on_hold", label: "معلقة", cardCls: "text-amber-600" },
  { key: "offered", label: "معروضة", cardCls: "text-gray-600" },
];

function normalizeTripStatusKey(raw) {
  const s = String(raw ?? "").toLowerCase().trim();
  if (!s) return "unknown";
  if (s === "تم" || s === "تمت" || s === "completed" || s === "done" || s === "finished" || s === "complete" || s === "مكتملة") return "completed";
  if (s === "terminated" || s === "متكنسلة" || s === "knsl" || s === "كنسل") return "terminated";
  if (s === "cancelled" || s === "ملغية" || s === "ملغاة" || s === "ملغي" || s === "cancel") return "cancelled";
  if (s === "on_hold" || s === "معلقة" || s === "معلق" || s === "suspended") return "on_hold";
  if (s === "in_progress" || s === "progress" || s === "active" || s === "pending" || s === "نشط" || s === "جارية" || s === "قيد التنفيذ") return "in_progress";
  if (s === "offered" || s === "معروضة") return "offered";
  const mapped = TRIP_STATUS[raw]?.key ?? TRIP_STATUS[s]?.key;
  return mapped || "other";
}

const tripStatusInfo = (s) => {
  const badge = tripStatusDisplayBadge(s);
  return {
    label: badge.label,
    cls: `${badge.color} text-white`,
    key: normalizeTripStatusKey(s),
  };
};

const DRIVER_TRIPS_LABEL = Object.fromEntries(DRIVER_TRIPS_COLS.map((c) => [c.key, c.label]));
const DRIVER_FINANCIALS_LABEL = Object.fromEntries(DRIVER_FINANCIALS_COLS.map((c) => [c.key, c.label]));
const DRIVER_FIN_CHANGES_LABEL = Object.fromEntries(DRIVER_FIN_CHANGES_COLS.map((c) => [c.key, c.label]));
const DRIVER_ACTIVITY_LABEL = Object.fromEntries(DRIVER_ACTIVITY_COLS.map((c) => [c.key, c.label]));
const DRIVER_VIOLATIONS_LABEL = Object.fromEntries(DRIVER_VIOLATIONS_COLS.map((c) => [c.key, c.label]));

function DriverTripsTab({ driverId, driverName, tripsCount, refreshKey = 0 }) {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [paymentModal, setPaymentModal] = useState({ open: false, tripId: null, tripTotalPrice: "" });
  const [detailModal, setDetailModal] = useState({ open: false, tripId: null });
  const [editModal, setEditModal] = useState({ open: false, trip: null });
  const [editLoading, setEditLoading] = useState(false);
  const PER_PAGE = 5;

  const openEditTrip = useCallback(async (trip) => {
    const tripId = trip?.id ?? trip?.trip_id;
    if (!tripId) return;
    setEditLoading(true);
    try {
      const { trip: fullTrip } = await fetchTripDetailsById(tripId);
      setEditModal({ open: true, trip: fullTrip ?? trip });
    } catch {
      setEditModal({ open: true, trip });
    } finally {
      setEditLoading(false);
    }
  }, []);

  const loadTrips = useCallback(() => {
    if (!driverId) return;
    setLoading(true);
    fetch(`${BASE}/driver-trips/${driverId}`)
      .then((r) => r.json())
      .then((d) => { setTrips(Array.isArray(d.trips) ? d.trips : []); setLoading(false); })
      .catch(() => setLoading(false));
  }, [driverId]);

  useEffect(() => { loadTrips(); }, [loadTrips, refreshKey]);
  useEffect(() => { setPage(1); }, [trips.length]);

  const statusCounts = useMemo(() => {
    const counts = { completed: 0, cancelled: 0, terminated: 0, in_progress: 0, pending: 0, offered: 0, other: 0 };
    trips.forEach((trip) => {
      const key = normalizeTripStatusKey(trip.trip_status ?? trip.status);
      if (counts[key] != null) counts[key] += 1;
      else counts.other += 1;
    });
    return counts;
  }, [trips]);

  const totalPages = Math.max(1, Math.ceil(trips.length / PER_PAGE));
  const paged = trips.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const pageNumbers = getPageNumbers(page, totalPages);
  const totalTrips = tripsCount ?? trips.length ?? 0;

  const handleExportTrips = (keys) => {
    const rows = trips.map((trip) => {
      const tripId = trip.id ?? trip.trip_id;
      const st = tripStatusInfo(trip.trip_status ?? trip.status);
      const total = Number(trip.total_price ?? trip.price ?? 0);
      const paid = Number(trip.amount_paid ?? 0);
      const remaining = Number(trip.remaining_amount ?? 0) || Math.max(0, total - paid);
      const commission = Number(trip.our_commission ?? trip.commission_amount ?? 0);
      const full = {
        tripId: String(tripId ?? ""),
        status: st.label,
        subType: trip.subscription_type ?? trip.trip_type ?? "اشتراك",
        from: trip.from ?? "—",
        to: trip.to ?? "—",
        region: trip.region ?? trip.city ?? "—",
        dateFrom: trip.start_date ?? trip.date_from ?? trip.trip_date ?? "—",
        dateTo: trip.end_date ?? trip.date_to ?? "—",
        customerName: trip.customer?.name ?? trip.customer_name ?? trip.client_name ?? "—",
        customerPhone: trip.customer?.phone ?? trip.customer_phone ?? "—",
        salesName: trip.sales?.[0]?.name ?? trip.sales_name ?? "—",
        total,
        commission,
        remaining,
      };
      return mkRow(full, keys, DRIVER_TRIPS_LABEL);
    });
    exportToExcel(rows, `رحلات_السائق_${driverId}`);
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex justify-end mb-1">
        <button
          type="button"
          onClick={() => setExportOpen(true)}
          disabled={loading || trips.length === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4a4746] hover:bg-[#383534] text-white text-xs font-bold disabled:opacity-50 transition-colors"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          تصدير
        </button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="border border-gray-100 rounded-xl p-4 bg-white shadow-sm text-right">
          <p className="text-xl font-bold text-[#c9a84c]">{totalTrips}</p>
          <p className="text-xs text-gray-400 mt-1">إجمالي الرحلات</p>
        </div>
        {STATUS_SUMMARY_ORDER.map((item) => (
          <div key={item.key} className="border border-gray-100 rounded-xl p-4 bg-white shadow-sm text-right">
            <p className={`text-xl font-bold ${item.cardCls}`}>{statusCounts[item.key] || 0}</p>
            <p className="text-xs text-gray-400 mt-1">{item.label}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-10">
          <div className="w-8 h-8 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
        </div>
      ) : paged.length === 0 ? (
        <p className="text-center text-sm text-gray-400 py-8">لا توجد رحلات للعرض</p>
      ) : (
        paged.map((trip) => {
          const st = tripStatusInfo(trip.trip_status ?? trip.status);
          const tripId = trip.id ?? trip.trip_id;
          const total = Number(trip.total_price ?? trip.price ?? 0);
          const paid = Number(trip.amount_paid ?? 0);
          const remaining = Number(trip.remaining_amount ?? 0) || Math.max(0, total - paid);
          const commission = Number(trip.our_commission ?? trip.commission_amount ?? 0);
          const customerName = trip.customer?.name ?? trip.customer_name ?? trip.client_name ?? null;
          const customerPhone = trip.customer?.phone ?? trip.customer_phone ?? trip.client_phone ?? "";
          const salesName = trip.sales?.[0]?.name ?? trip.sales_name ?? trip.employee_name ?? null;
          const isRegistered = Boolean(trip.customer_id ?? customerName);
          const dateFrom = trip.start_date ?? trip.date_from ?? trip.trip_date;
          const dateTo = trip.end_date ?? trip.date_to;
          const subType = trip.subscription_type ?? trip.trip_type ?? "اشتراك";
          const region = trip.region ?? trip.city ?? "";

          return (
            <div key={tripId} className="bg-white rounded-xl shadow-sm border border-gray-100 flex flex-col md:flex-row overflow-hidden">
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-base font-bold text-gray-800">#{tripId}</span>
                    <span className={`${st.cls} text-xs px-2.5 py-0.5 rounded-full font-medium`}>{st.label}</span>
                    <span className={`text-xs px-2.5 py-0.5 rounded-md font-medium ${isRegistered ? "bg-green-50 text-green-700 border border-green-200" : "bg-amber-50 text-amber-700 border border-amber-200"}`}>
                      {isRegistered ? "مسجل" : "غير مسجل"}
                    </span>
                    <span className="border border-gray-200 text-gray-500 text-xs px-2.5 py-0.5 rounded-md bg-white">{subType}</span>
                    {salesName && <span className="text-xs text-gray-600 font-medium">{salesName}</span>}
                  </div>
                  <div className="text-[#bd8b2a] font-bold text-xl">{fmtMoney(total)} ر.س</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-gray-600">
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 justify-end">
                      <span className="font-semibold text-gray-800 text-right">{trip.from ?? "—"}</span>
                      {trip.to && (
                        <>
                          <span className="text-gray-400">←</span>
                          <span className="text-gray-500">{trip.to}</span>
                        </>
                      )}
                      <MapPin className="w-4 h-4 text-[#bd8b2a] shrink-0" />
                    </div>
                    {region && (
                      <div className="flex items-center gap-2 justify-end pr-5">
                        <span>{region}</span>
                        <span className="bg-amber-50 text-amber-700 text-[10px] px-1.5 py-0.5 rounded">المنطقة</span>
                      </div>
                    )}
                    <div className="text-gray-500 text-right pr-5">
                      السائق: <span className="font-medium text-gray-800">{driverName || "—"}</span>
                    </div>
                  </div>

                  <div className="space-y-1.5 md:border-r md:border-l border-gray-100 md:px-4">
                    <div className="flex items-center gap-1.5 text-gray-500 justify-end">
                      <span>{fmtTripDate(dateFrom)}{dateTo ? ` إلى ${fmtTripDate(dateTo)}` : ""}</span>
                      <Calendar className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    </div>
                    {(customerName || customerPhone) && (
                      <div className="text-gray-500 text-right">
                        {customerName && <span className="font-medium text-gray-800">{customerName}</span>}
                        {customerName && customerPhone && <span> — </span>}
                        {customerPhone && <span className="font-medium text-gray-800">{customerPhone}</span>}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col justify-center space-y-1.5 md:mr-auto text-right min-w-[120px]">
                    <div className="text-gray-500">
                      العمولة: <span className="font-semibold text-[#bd8b2a]">{fmtMoney(commission)} ر.س</span>
                    </div>
                    <div className="text-gray-500">
                      المتبقي: <span className="font-semibold text-[#bd8b2a]">{fmtMoney(remaining)} ر.س</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-gray-50/50 p-4 border-r border-gray-100 flex flex-col gap-2 justify-center w-full md:w-44 text-center shrink-0">
                <span className="text-xs font-semibold text-gray-400 mb-1 block">الإجراءات</span>

                {!isCancelledTrip(trip) && !isTripCommissionFullyPaid(trip) && (
                <button
                  type="button"
                  onClick={() => setPaymentModal({ open: true, tripId, tripTotalPrice: total })}
                  className="flex items-center justify-center gap-1 bg-[#474747] text-white text-xs py-1.5 px-3 rounded hover:bg-black transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" /> إضافة دفعة
                </button>
                )}

                <button
                  type="button"
                  onClick={() => tripId && setDetailModal({ open: true, tripId })}
                  disabled={!tripId}
                  className="flex items-center justify-center gap-1 bg-white border border-gray-300 text-gray-700 text-xs py-1.5 px-3 rounded hover:bg-gray-50 transition-colors disabled:opacity-40"
                >
                  <Eye className="w-3.5 h-3.5 text-gray-400" /> عرض التفاصيل
                </button>

                <button
                  type="button"
                  onClick={() => openEditTrip(trip)}
                  disabled={editLoading}
                  className="flex items-center justify-center gap-1 bg-white border border-gray-300 text-gray-700 text-xs py-1.5 px-3 rounded hover:bg-gray-50 transition-colors disabled:opacity-40"
                >
                  <Edit2 className="w-3.5 h-3.5 text-gray-400" /> تعديل
                </button>
              </div>
            </div>
          );
        })
      )}

      {trips.length > PER_PAGE && (
        <div className="flex items-center justify-center gap-1.5 pt-2">
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="w-8 h-8 flex items-center justify-center rounded-full border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 text-sm"
          >
            ‹
          </button>
          {pageNumbers.map((n, i) =>
            n === "…" ? (
              <span key={`ellipsis-${i}`} className="w-8 h-8 flex items-center justify-center text-gray-400 text-xs">…</span>
            ) : (
              <button
                key={n}
                type="button"
                onClick={() => setPage(n)}
                className={`w-8 h-8 rounded-full text-xs font-bold border transition-colors ${
                  page === n ? "bg-[#c9a84c] text-white border-[#c9a84c]" : "border-gray-200 text-gray-600 hover:bg-gray-50"
                }`}
              >
                {n}
              </button>
            )
          )}
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="w-8 h-8 flex items-center justify-center rounded-full border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 text-sm"
          >
            ›
          </button>
        </div>
      )}

      <AddPaymentModal
        isOpen={paymentModal.open}
        onClose={() => setPaymentModal({ open: false, tripId: null, tripTotalPrice: "" })}
        tripId={paymentModal.tripId}
        tripTotalPrice={paymentModal.tripTotalPrice}
        onSuccess={() => {
          loadTrips();
          onFinancialRefresh?.();
        }}
      />

      <TripDetailModal
        isOpen={detailModal.open}
        onClose={() => setDetailModal({ open: false, tripId: null })}
        tripId={detailModal.tripId}
      />

      <EditOfferedTripModal
        isOpen={editModal.open}
        trip={editModal.trip}
        title={editModal.trip ? `تعديل الرحلة #${editModal.trip.id ?? editModal.trip.trip_id}` : undefined}
        onClose={() => setEditModal({ open: false, trip: null })}
        onSuccess={() => {
          setEditModal({ open: false, trip: null });
          loadTrips();
        }}
      />

      <ExportColumnsModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        columns={DRIVER_TRIPS_COLS}
        onExport={handleExportTrips}
        title="تصدير سجل الرحلات"
      />
    </div>
  );
}

function tripFinancials(trip) {
  const total = Number(trip.total_price ?? trip.price ?? 0) || 0;
  const paid = Number(trip.amount_paid ?? trip.paid_amount ?? 0) || 0;
  const remaining = Number(trip.remaining_amount ?? 0) || Math.max(0, total - paid);
  const commission = Number(trip.our_commission ?? trip.commission_amount ?? trip.commission ?? 0) || 0;
  const payments = Array.isArray(trip.payments) ? trip.payments : [];
  const paymentsCount = payments.length || Number(trip.payments_count ?? 0) || 0;
  return { total, paid, remaining, commission, paymentsCount };
}

function buildDriverFinancialChanges(trips = [], refunds = []) {
  const changes = [];

  trips.forEach((trip) => {
    const tripId = trip.id ?? trip.trip_id;
    const f = tripFinancials(trip);
    const route = [trip.from, trip.to].filter(Boolean).join(" → ");
    const tripLabel = route ? `رحلة #${tripId} (${route})` : `رحلة #${tripId}`;
    const created = trip.created_at ?? trip.start_date ?? trip.trip_date;

    if (f.total > 0) {
      changes.push({
        id: `trip-${tripId}-price`,
        date: created,
        tripId,
        action: "تحديد سعر الرحلة",
        detail: `${tripLabel}: تم تحديد سعر الرحلة بـ ${fmtMoney(f.total)} ر.س`,
        tone: "gold",
      });
    }

    if (f.commission !== 0) {
      changes.push({
        id: `trip-${tripId}-commission`,
        date: trip.commission_transfer_date ?? trip.updated_at ?? created,
        tripId,
        action: "احتساب العمولة",
        detail: `${tripLabel}: عمولتنا ${fmtMoney(f.commission)} ر.س`,
        tone: "gray",
      });
    }

    const payments = Array.isArray(trip.payments) ? trip.payments : [];
    payments.forEach((p, idx) => {
      const amount = Number(p.paid_amount ?? p.amount ?? p.payment_amount ?? 0) || 0;
      const method = p.transfer_method ?? p.method ?? p.payment_method;
      const approvedBy =
        p.approved_by_name ?? p.approved_by ?? p.sales_name ?? p.sales?.name ?? p.employee_name;
      const note = p.notes ?? p.payment_note ?? p.note;
      const parts = [
        `${tripLabel}: تحصيل ${fmtMoney(amount)} ر.س`,
        method ? `بطريقة ${method}` : null,
        note ? `— ${note}` : null,
      ].filter(Boolean);

      changes.push({
        id: `pay-${p.id ?? `${tripId}-${idx}`}`,
        date: p.payment_date ?? p.created_at ?? created,
        tripId,
        action: "تحصيل دفعة",
        detail: parts.join(" "),
        approvedBy: approvedBy || null,
        tone: "green",
      });
    });

    if (f.remaining > 0) {
      changes.push({
        id: `trip-${tripId}-remaining`,
        date: trip.updated_at ?? created,
        tripId,
        action: "متبقي على الرحلة",
        detail: `${tripLabel}: المتبقي ${fmtMoney(f.remaining)} ر.س من أصل ${fmtMoney(f.total)} ر.س`,
        tone: "red",
      });
    }
  });

  refunds.forEach((r) => {
    const tripId = r.tripId ?? r.tripNumber ?? r.trip_id;
    const amount = Number(r.proposedAmount ?? r.confirmed_refund_amount ?? r.amount ?? 0) || 0;
    const status = r.status ?? "";
    const approved = /قبول|approved/i.test(String(status));
    const rejected = /رفض|rejected/i.test(String(status));
    changes.push({
      id: `refund-${r.id ?? tripId}`,
      date: r.date ?? r.created_at,
      tripId,
      action: approved ? "قبول استرداد" : rejected ? "رفض استرداد" : "طلب استرداد",
      detail: `رحلة #${tripId}: ${fmtMoney(amount)} ر.س${r.reason ? ` — ${r.reason}` : ""}`,
      tone: approved ? "red" : rejected ? "gray" : "gold",
    });
  });

  return changes.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
}

const CHANGE_TONE = {
  gold: "bg-amber-50 text-[#b88121] border-amber-200",
  green: "bg-green-50 text-green-600 border-green-200",
  red: "bg-red-50 text-red-600 border-red-200",
  gray: "bg-gray-50 text-gray-600 border-gray-200",
};

function DriverFinancialChangesTab({ driverId, driverPhone, refreshKey = 0 }) {
  const [changes, setChanges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tripFilter, setTripFilter] = useState("الكل");
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    if (!driverId) return undefined;
    const ctrl = new AbortController();
    setLoading(true);
    setError("");

    Promise.all([
      fetch(`${BASE}/driver-trips/${driverId}`, {
        headers: { Accept: "application/json" },
        signal: ctrl.signal,
      }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))),
      fetch(`${BASE}/all-refunds`, {
        headers: { Accept: "application/json" },
        signal: ctrl.signal,
      })
        .then((r) => (r.ok ? r.json() : { data: [] }))
        .catch(() => ({ data: [] })),
    ])
      .then(([tripsRes, refundsRes]) => {
        if (ctrl.signal.aborted) return;
        const trips = Array.isArray(tripsRes?.trips) ? tripsRes.trips : [];
        const tripIds = new Set(trips.map((t) => String(t.id ?? t.trip_id)));
        const phone = String(driverPhone ?? "").replace(/\D/g, "");
        const allRefunds = Array.isArray(refundsRes?.data) ? refundsRes.data : [];
        const refunds = allRefunds.filter((r) => {
          const tid = String(r.tripId ?? r.tripNumber ?? r.trip_id ?? "");
          if (tripIds.has(tid)) return true;
          const rPhone = String(r.driverNumber ?? r.driver_phone ?? "").replace(/\D/g, "");
          return phone && rPhone && (rPhone.endsWith(phone) || phone.endsWith(rPhone));
        });
        setChanges(buildDriverFinancialChanges(trips, refunds));
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        if (!ctrl.signal.aborted) {
          setError(err.message || "فشل تحميل سجل التغيرات المالية");
          setLoading(false);
        }
      });

    return () => ctrl.abort();
  }, [driverId, driverPhone, refreshKey]);

  const tripOptions = Array.from(
    new Set(changes.map((c) => String(c.tripId)).filter((id) => id && id !== "undefined" && id !== "null"))
  );

  const filtered =
    tripFilter === "الكل" ? changes : changes.filter((c) => String(c.tripId) === String(tripFilter));

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <div className="w-8 h-8 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error) {
    return <p className="text-center text-sm text-red-500 py-8">{error}</p>;
  }

  return (
    <div className="space-y-4" dir="rtl">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500 shrink-0">تصفية بالرحلة</label>
          <select
            value={tripFilter}
            onChange={(e) => setTripFilter(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#c9a84c]/30"
          >
            <option value="الكل">كل الرحلات</option>
            {tripOptions.map((id) => (
              <option key={id} value={id}>
                رحلة #{id}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <p className="text-xs text-gray-400">{filtered.length} تغيير مالي</p>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            disabled={filtered.length === 0}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#4a4746] hover:bg-[#383534] text-white text-xs font-bold disabled:opacity-50 transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            تصدير
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-center text-sm text-gray-400 py-8">لا توجد تغيرات مالية مسجلة</p>
      ) : (
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-[#c9a84c]">سجل التغيرات المالية</h3>
          <div className="space-y-3">
            {filtered.map((c) => (
              <div key={c.id} className="flex items-start gap-3 border-b border-gray-50 pb-3 last:border-0">
                <span className={`shrink-0 text-[11px] px-2.5 py-1 rounded-lg font-bold border ${CHANGE_TONE[c.tone] || CHANGE_TONE.gray}`}>
                  {c.action}
                </span>
                <div className="flex-1 text-right min-w-0">
                  <p className="text-sm text-gray-700 leading-relaxed">{c.detail}</p>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                    <p className="text-[11px] text-gray-400">{fmtDate(c.date)}</p>
                    {c.tripId != null && (
                      <p className="text-[11px] text-[#c9a84c] font-semibold">رحلة #{c.tripId}</p>
                    )}
                    {c.approvedBy && (
                      <p className="text-[11px] text-green-600 font-semibold">اعتمدها: {c.approvedBy}</p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ExportColumnsModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        columns={DRIVER_FIN_CHANGES_COLS}
        onExport={(keys) => {
          const rows = filtered.map((c) => mkRow({
            action: c.action,
            detail: c.detail,
            date: fmtDate(c.date),
            tripId: c.tripId != null ? `#${c.tripId}` : "—",
            approvedBy: c.approvedBy || "—",
          }, keys, DRIVER_FIN_CHANGES_LABEL));
          exportToExcel(rows, `سجل_التغيرات_المالية_${driverId}`);
        }}
        title="تصدير سجل التغيرات المالية"
      />
    </div>
  );
}

const DRIVER_ACTIVITY_ACTIONS = {
  create_trip: { label: "إنشاء رحلة", tone: "gold" },
  edit_trip: { label: "تعديل رحلة", tone: "gray" },
  delete_trip: { label: "حذف رحلة", tone: "red" },
  assign_driver: { label: "إسناد سائق", tone: "gold" },
  unassign_driver: { label: "إلغاء إسناد", tone: "red" },
  trip_payment: { label: "دفعة", tone: "green" },
  approve_trip: { label: "موافقة رحلة", tone: "green" },
  reject_trip: { label: "رفض رحلة", tone: "red" },
  driver_violation: { label: "مخالفة / تنبيه", tone: "red" },
  status_changed: { label: "تغيير الحالة", tone: "gold" },
  update_driver: { label: "تعديل بيانات", tone: "gray" },
  create_driver: { label: "إنشاء سائق", tone: "green" },
  refund: { label: "استرداد", tone: "red" },
  trip_refund: { label: "استرداد", tone: "red" },
  add_note: { label: "ملاحظة", tone: "gray" },
  rating: { label: "تقييم", tone: "gold" },
};

function activityActionInfo(actionType) {
  return DRIVER_ACTIVITY_ACTIONS[actionType] || { label: actionType || "تغيير", tone: "gray" };
}

function formatActivityDateTime(raw) {
  if (!raw) return { date: "—", time: "" };
  const d = new Date(String(raw).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return { date: String(raw), time: "" };
  return {
    date: d.toLocaleDateString("ar-EG"),
    time: d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
  };
}

/** سجل كل التغيرات على السائق من /logs/driver/{id} */
function DriverActivityChangesTab({ driverId, refreshKey = 0 }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionFilter, setActionFilter] = useState("الكل");
  const [exportOpen, setExportOpen] = useState(false);
  const [salesList, setSalesList] = useState([]);
  const [platformAccounts, setPlatformAccounts] = useState([]);

  const salesByKey = useMemo(() => buildSalesNameByKey(salesList), [salesList]);
  const accountNameById = useMemo(
    () => buildPlatformAccountNameById(platformAccounts),
    [platformAccounts],
  );

  useEffect(() => {
    fetchSalesList()
      .then((list) => setSalesList(Array.isArray(list) ? list : []))
      .catch(() => {});
    fetchPlatformAccounts()
      .then((list) => setPlatformAccounts(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!driverId) return undefined;
    const ctrl = new AbortController();
    setLoading(true);
    setError("");

    fetch(`${BASE}/logs/driver/${encodeURIComponent(driverId)}`, {
      headers: { Accept: "application/json" },
      signal: ctrl.signal,
    })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => {
        if (ctrl.signal.aborted) return;
        const list = Array.isArray(data?.logs) ? data.logs : Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
        setLogs(
          [...list].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
        );
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        if (!ctrl.signal.aborted) {
          setError(err.message || "فشل تحميل سجل التغيرات");
          setLoading(false);
        }
      });

    return () => ctrl.abort();
  }, [driverId, refreshKey]);

  const actionTypes = ["الكل", ...new Set(logs.map((l) => l.action_type).filter(Boolean))];
  const filtered =
    actionFilter === "الكل" ? logs : logs.filter((l) => l.action_type === actionFilter);

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <div className="w-8 h-8 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error) {
    return <p className="text-center text-sm text-red-500 py-8">{error}</p>;
  }

  return (
    <div className="space-y-4" dir="rtl">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500 shrink-0">نوع التغيير</label>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#c9a84c]/30"
          >
            {actionTypes.map((t) => (
              <option key={t} value={t}>
                {t === "الكل" ? "كل الأنواع" : activityActionInfo(t).label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <p className="text-xs text-gray-400">{filtered.length} تغيير</p>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            disabled={filtered.length === 0}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#4a4746] hover:bg-[#383534] text-white text-xs font-bold disabled:opacity-50 transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            تصدير
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-center text-sm text-gray-400 py-8">لا توجد تغيرات مسجلة لهذا السائق</p>
      ) : (
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-[#c9a84c]">سجل التغيرات</h3>
          <div className="space-y-3">
            {filtered.map((log) => {
              const info = activityActionInfo(log.action_type);
              const { date, time } = formatActivityDateTime(log.created_at);
              const actorDisplay = resolveActivityLogActorDisplay(log, {
                salesByKey,
                accountNameById,
              });
              const byName =
                actorDisplay.employeeLabel ||
                log.sales_user?.name ||
                log.admin?.name ||
                log.performed_by_name ||
                log.user_name ||
                null;
              const title = log.title || info.label;
              const description = log.description || "—";

              return (
                <div key={log.id} className="flex items-start gap-3 border-b border-gray-50 pb-3 last:border-0">
                  <span className={`shrink-0 text-[11px] px-2.5 py-1 rounded-lg font-bold border ${CHANGE_TONE[info.tone] || CHANGE_TONE.gray}`}>
                    {info.label}
                  </span>
                  <div className="flex-1 text-right min-w-0">
                    <p className="text-sm font-semibold text-gray-800">{title}</p>
                    <p className="text-sm text-gray-600 leading-relaxed mt-0.5">{description}</p>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                      <p className="text-[11px] text-gray-400">
                        {date}{time ? ` • ${time}` : ""}
                      </p>
                      {log.trip_id != null && (
                        <p className="text-[11px] text-[#c9a84c] font-semibold">رحلة #{log.trip_id}</p>
                      )}
                      {byName && (
                        <p className="text-[11px] text-green-600 font-semibold">بواسطة: {byName}</p>
                      )}
                    </div>
                    <ActivityLogActorMeta actor={actorDisplay} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ExportColumnsModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        columns={DRIVER_ACTIVITY_COLS}
        onExport={(keys) => {
          const rows = filtered.map((log) => {
            const info = activityActionInfo(log.action_type);
            const { date, time } = formatActivityDateTime(log.created_at);
            const actorDisplay = resolveActivityLogActorDisplay(log, {
              salesByKey,
              accountNameById,
            });
            const byName =
              actorDisplay.employeeLabel
              || log.sales_user?.name
              || log.admin?.name
              || log.performed_by_name
              || log.user_name
              || "—";
            return mkRow({
              action: info.label,
              title: log.title || info.label,
              description: log.description || "—",
              date: `${date}${time ? ` • ${time}` : ""}`,
              tripId: log.trip_id != null ? `#${log.trip_id}` : "—",
              byName,
              accountName: actorDisplay.accountLabel || "—",
            }, keys, DRIVER_ACTIVITY_LABEL);
          });
          exportToExcel(rows, `سجل_التغيرات_${driverId}`);
        }}
        title="تصدير سجل التغيرات"
      />
    </div>
  );
}

function DriverFinancialsTab({ driverId, refreshKey = 0 }) {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [hiddenCols, setHiddenCols] = useState(new Set());
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const toggleCol = (key) => setHiddenCols((prev) => { const next = new Set(prev); next.has(key) ? next.delete(key) : next.add(key); return next; });
  const PER_PAGE = 8;

  useEffect(() => {
    if (!driverId) return;
    setLoading(true);
    fetchDriverPaymentsReport(driverId)
      .then(({ trips: list }) => {
        setTrips(Array.isArray(list) ? list : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [driverId, refreshKey]);

  const filteredTrips = useMemo(() => {
    return trips.filter((t) => {
      const raw = t.start_date ?? t.date_from ?? t.trip_date;
      if (!raw) return true;
      const d = new Date(raw);
      if (filterDateFrom && d < new Date(filterDateFrom)) return false;
      if (filterDateTo && d > new Date(filterDateTo + "T23:59:59")) return false;
      return true;
    });
  }, [trips, filterDateFrom, filterDateTo]);

  const totals = filteredTrips.reduce(
    (acc, t) => {
      const f = tripFinancials(t);
      acc.total += f.total;
      acc.paid += f.paid;
      acc.remaining += f.remaining;
      acc.commission += f.commission;
      return acc;
    },
    { total: 0, paid: 0, remaining: 0, commission: 0 }
  );

  const totalPages = Math.max(1, Math.ceil(filteredTrips.length / PER_PAGE));
  const paged = filteredTrips.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const pageNumbers = getPageNumbers(page, totalPages);

  const summaryCards = [
    { label: "إجمالي أسعار الرحلات", value: totals.total, cls: "text-gray-800" },
    { label: "إجمالي المدفوع", value: totals.paid, cls: "text-green-600" },
    { label: "إجمالي المتبقي", value: totals.remaining, cls: "text-red-600" },
    { label: "إجمالي عمولتنا", value: totals.commission, cls: "text-[#bd8b2a]" },
  ];

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <div className="w-8 h-8 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DateRangeFilter
          dateFrom={filterDateFrom}
          dateTo={filterDateTo}
          onDateFromChange={(v) => { setFilterDateFrom(v); setPage(1); }}
          onDateToChange={(v) => { setFilterDateTo(v); setPage(1); }}
          onClear={() => { setFilterDateFrom(""); setFilterDateTo(""); setPage(1); }}
        />
        <div className="flex items-center gap-2">
          <ColVisibilityToggle columns={DRIVER_FINANCIALS_COLS} hidden={hiddenCols} onToggle={toggleCol} />
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            disabled={filteredTrips.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4a4746] hover:bg-[#383534] text-white text-xs font-bold disabled:opacity-50 transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            تصدير
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {summaryCards.map((c) => (
          <div key={c.label} className="border border-gray-100 rounded-xl p-4 bg-white shadow-sm text-right">
            <p className={`text-lg font-bold ${c.cls}`}>{fmtMoney(c.value)} ر.س</p>
            <p className="text-xs text-gray-400 mt-1">{c.label}</p>
          </div>
        ))}
      </div>

      {filteredTrips.length === 0 ? (
        <p className="text-center text-sm text-gray-400 py-8">
          {trips.length === 0 ? "لا توجد رحلات لعرض تفاصيلها المالية" : "لا توجد رحلات في النطاق الزمني المحدد"}
        </p>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead>
                <tr className="bg-[#f9f6f0] border-b border-gray-100">
                  {DRIVER_FINANCIALS_COLS.filter((c) => !hiddenCols.has(c.key)).map((c) => (
                    <th key={c.key} className="px-4 py-3 text-xs font-semibold text-gray-500 whitespace-nowrap">{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paged.map((trip) => {
                  const tripId = trip.id ?? trip.trip_id;
                  const st = tripStatusInfo(trip.trip_status ?? trip.status);
                  const f = tripFinancials(trip);
                  const dateFrom = trip.start_date ?? trip.date_from ?? trip.trip_date;
                  const vis = new Set(DRIVER_FINANCIALS_COLS.filter((c) => !hiddenCols.has(c.key)).map((c) => c.key));
                  return (
                    <tr key={tripId} className="border-b border-gray-50 hover:bg-gray-50/60 transition-colors">
                      {vis.has("tripId") && <td className="px-4 py-3 font-bold text-gray-800 whitespace-nowrap">#{tripId}</td>}
                      {vis.has("date") && <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{fmtTripDate(dateFrom)}</td>}
                      {vis.has("status") && <td className="px-4 py-3"><span className={`${st.cls} text-xs px-2.5 py-0.5 rounded-full font-medium`}>{st.label}</span></td>}
                      {vis.has("total") && <td className="px-4 py-3 font-semibold text-gray-800 whitespace-nowrap">{fmtMoney(f.total)} ر.س</td>}
                      {vis.has("paid") && <td className="px-4 py-3 font-semibold text-green-600 whitespace-nowrap">{fmtMoney(f.paid)} ر.س</td>}
                      {vis.has("payments") && <td className="px-4 py-3 text-gray-600 text-center">{f.paymentsCount}</td>}
                      {vis.has("remaining") && <td className={`px-4 py-3 font-semibold whitespace-nowrap ${f.remaining > 0 ? "text-red-600" : "text-gray-500"}`}>{fmtMoney(f.remaining)} ر.س</td>}
                      {vis.has("commission") && <td className="px-4 py-3 font-semibold text-[#bd8b2a] whitespace-nowrap">{fmtMoney(f.commission)} ر.س</td>}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#f9f6f0] border-t border-gray-200 font-bold text-gray-800">
                  {(() => {
                    const visCols = DRIVER_FINANCIALS_COLS.filter((c) => !hiddenCols.has(c.key));
                    const headerCols = ["tripId", "date", "status"].filter((k) => !hiddenCols.has(k));
                    return visCols.map((c, i) => {
                      if (headerCols.includes(c.key)) {
                        if (i === 0) return <td key={c.key} className="px-4 py-3 whitespace-nowrap" colSpan={headerCols.length}>الإجمالي</td>;
                        return null;
                      }
                      if (c.key === "total") return <td key="total" className="px-4 py-3 whitespace-nowrap">{fmtMoney(totals.total)} ر.س</td>;
                      if (c.key === "paid") return <td key="paid" className="px-4 py-3 text-green-600 whitespace-nowrap">{fmtMoney(totals.paid)} ر.س</td>;
                      if (c.key === "payments") return <td key="payments" className="px-4 py-3" />;
                      if (c.key === "remaining") return <td key="remaining" className="px-4 py-3 text-red-600 whitespace-nowrap">{fmtMoney(totals.remaining)} ر.س</td>;
                      if (c.key === "commission") return <td key="commission" className="px-4 py-3 text-[#bd8b2a] whitespace-nowrap">{fmtMoney(totals.commission)} ر.س</td>;
                      return null;
                    });
                  })()}
                </tr>
              </tfoot>
            </table>
          </div>

          {trips.length > PER_PAGE && (
            <div className="flex items-center justify-center gap-1.5 py-3">
              <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="w-8 h-8 flex items-center justify-center rounded-full border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 text-sm">›</button>
              {pageNumbers.map((n, i) =>
                n === "…" ? (
                  <span key={`ellipsis-${i}`} className="w-8 h-8 flex items-center justify-center text-gray-400 text-xs">…</span>
                ) : (
                  <button key={n} type="button" onClick={() => setPage(n)} className={`w-8 h-8 rounded-full text-xs font-bold border transition-colors ${page === n ? "bg-[#c9a84c] text-white border-[#c9a84c]" : "border-gray-200 text-gray-600 hover:bg-gray-50"}`}>{n}</button>
                )
              )}
              <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="w-8 h-8 flex items-center justify-center rounded-full border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 text-sm">‹</button>
            </div>
          )}
        </div>
      )}

      <ExportColumnsModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        columns={DRIVER_FINANCIALS_COLS}
        onExport={(keys) => {
          const rows = trips.map((trip) => {
            const tripId = trip.id ?? trip.trip_id;
            const st = tripStatusInfo(trip.trip_status ?? trip.status);
            const f = tripFinancials(trip);
            const dateFrom = trip.start_date ?? trip.date_from ?? trip.trip_date;
            return mkRow({
              tripId: String(tripId ?? ""),
              date: fmtTripDate(dateFrom),
              status: st.label,
              total: f.total,
              paid: f.paid,
              payments: f.paymentsCount,
              remaining: f.remaining,
              commission: f.commission,
            }, keys, DRIVER_FINANCIALS_LABEL);
          });
          exportToExcel(rows, `التفاصيل_المالية_${driverId}`);
        }}
        title="تصدير التفاصيل المالية"
      />
    </div>
  );
}

const VIOLATION_TYPE = {
  تنبيه: { cls: "bg-blue-100 text-blue-600 border border-blue-200" },
  إنذار: { cls: "bg-red-100 text-red-500 border border-red-200" },
  شكوى: { cls: "bg-red-50 text-red-600 border border-red-100" },
  مخالفة: { cls: "bg-orange-50 text-orange-700 border border-orange-100" },
  ملاحظه: { cls: "bg-amber-100 text-amber-600 border border-amber-200" },
};
const violationInfo = (t) => VIOLATION_TYPE[normalizeViolationType(t)] || { cls: "bg-gray-100 text-gray-500 border border-gray-200" };

function useDriverViolationsData(driverId, refreshKey) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!driverId) {
      setRecords([]);
      setLoading(false);
      return undefined;
    }

    const ctrl = new AbortController();
    setLoading(true);
    setError(null);

    fetchDriverViolations(driverId, ctrl.signal)
      .then((list) => {
        if (!ctrl.signal.aborted) setRecords(list);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        if (!ctrl.signal.aborted) setError(err.message || "فشل تحميل البيانات");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [driverId, refreshKey]);

  return { records, loading, error };
}

function ViolationRecordCard({ record, index, showRating = false }) {
  const type = normalizeViolationType(record.type ?? record.violation_type ?? "تنبيه");
  const info = violationInfo(type);
  const salesName = getViolationSalesName(record);
  const message = record.message ?? record.description ?? record.reason ?? "—";
  const rating = record.rating != null ? Number(record.rating) : null;

  return (
    <div key={record.id || index} className="bg-white border border-gray-100 rounded-2xl px-5 py-4 space-y-1.5">
      <div className="flex items-center justify-end gap-3 flex-wrap">
        {showRating && rating != null && !Number.isNaN(rating) && (
          <StarDisplay value={rating} />
        )}
        <span className="text-xs text-gray-400">{fmtDate(getViolationDate(record))}</span>
        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${info.cls}`}>
          {isNoteRecord(record) ? "ملاحظة" : type}
        </span>
      </div>
      <p className="text-sm font-semibold text-gray-800 text-right">{message}</p>
      {salesName && (
        <p className="text-xs text-gray-500 text-right">
          بواسطة: <span className="font-medium text-gray-700">{salesName}</span>
        </p>
      )}
    </div>
  );
}

function DriverViolationsTab({ driverId, refreshKey }) {
  const { records, loading, error } = useDriverViolationsData(driverId, refreshKey);
  const violations = records.filter(isViolationRecord);
  const [exportOpen, setExportOpen] = useState(false);

  if (loading) return <div className="flex justify-center py-10"><div className="w-8 h-8 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" /></div>;
  if (error) return <p className="text-center text-sm text-gray-400 py-8">{error}</p>;
  if (!violations.length) return <p className="text-center text-sm text-gray-400 py-8">لا توجد مخالفات أو تنبيهات</p>;

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setExportOpen(true)}
          disabled={violations.length === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4a4746] hover:bg-[#383534] text-white text-xs font-bold disabled:opacity-50 transition-colors"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          تصدير
        </button>
      </div>
      {violations.map((record, index) => (
        <ViolationRecordCard key={record.id || index} record={record} index={index} />
      ))}

      <ExportColumnsModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        columns={DRIVER_VIOLATIONS_COLS}
        onExport={(keys) => {
          const rows = violations.map((record) => mkRow({
            type: normalizeViolationType(record.type ?? record.violation_type ?? "تنبيه"),
            message: record.message ?? record.description ?? record.reason ?? "—",
            date: fmtDate(getViolationDate(record)),
            sales: getViolationSalesName(record) || "—",
          }, keys, DRIVER_VIOLATIONS_LABEL));
          exportToExcel(rows, `مخالفات_السائق_${driverId}`);
        }}
        title="تصدير المخالفات والتنبيهات"
      />
    </div>
  );
}

function DriverNotesTab({ driverId, refreshKey, onAddNote }) {
  const { records, loading, error } = useDriverViolationsData(driverId, refreshKey);
  const notes = records.filter(isNoteRecord);

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center px-2">
        <button
          type="button"
          onClick={onAddNote}
          className="flex items-center gap-1.5 text-xs border border-gray-200 px-3 py-1.5 rounded-lg text-gray-500 hover:bg-gray-50 bg-white"
        >
          <Plus className="w-3.5 h-3.5" />
          إضافة ملاحظة
        </button>
        <h3 className="font-semibold text-gray-700">الملاحظات الإدارية</h3>
      </div>

      {loading ? (
        <div className="flex justify-center py-10">
          <div className="w-8 h-8 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
        </div>
      ) : error ? (
        <p className="text-center text-sm text-gray-400 py-8">{error}</p>
      ) : !notes.length ? (
        <p className="text-center text-sm text-gray-400 py-8">لا توجد ملاحظات</p>
      ) : (
        <div className="space-y-3">
          {notes.map((record, index) => (
            <ViolationRecordCard key={record.id || index} record={record} index={index} showRating />
          ))}
        </div>
      )}
    </div>
  );
}

function StarDisplay({ value, size = "sm" }) {
  const score = Number(value);
  const filled = Number.isFinite(score) ? Math.round(score) : 0;
  const sizeClass = size === "lg" ? "w-5 h-5" : "w-4 h-4";

  return (
    <span className="inline-flex items-center gap-0.5" dir="ltr" aria-label={filled ? `${filled} من 5` : "بدون تقييم"}>
      {[1, 2, 3, 4, 5].map((star) => (
        <svg
          key={star}
          className={`${sizeClass} ${star <= filled ? "fill-amber-400 text-amber-400" : "text-gray-200 fill-gray-200"}`}
          viewBox="0 0 20 20"
        >
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
        </svg>
      ))}
    </span>
  );
}

const RATING_TYPE_STYLES = {
  "شكوى": "bg-red-50 text-red-600 border border-red-100",
  "ملاحظة": "bg-blue-50 text-blue-600 border border-blue-100",
  "تنبيه": "bg-amber-50 text-amber-700 border border-amber-100",
  "مخالفة": "bg-orange-50 text-orange-700 border border-orange-100",
};

function DriverRatingsTab({ driverId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!driverId) return;
    setLoading(true);
    setError(null);
    fetch(`${BASE}/driver-rating/${driverId}`, { headers: { Accept: "application/json" } })
      .then((r) => {
        if (!r.ok) throw new Error(`فشل تحميل التقييمات (${r.status})`);
        return r.json();
      })
      .then((d) => { setData(d); setLoading(false); })
      .catch((err) => { setError(err.message); setLoading(false); });
  }, [driverId]);

  if (loading) return <div className="flex justify-center py-10"><div className="w-8 h-8 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" /></div>;
  if (error) return <p className="text-center text-sm text-red-500 py-8">{error}</p>;

  const avg = parseFloat(data?.average_rating) || 0;
  const total = data?.total_records || 0;
  const details = Array.isArray(data?.details) ? data.details : [];

  return (
    <div className="space-y-4" dir="rtl">
      <div className="bg-white border border-gray-100 rounded-2xl p-6 flex items-center justify-between gap-4">
        <div className="text-center">
          <p className="text-3xl font-extrabold text-gray-800">{total}</p>
          <p className="text-xs text-gray-400 mt-1">إجمالي التقييمات</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <p className="text-xs font-semibold text-gray-500">متوسط التقييم</p>
          <div className="flex items-center gap-2">
            <StarDisplay value={avg} size="lg" />
            <span className="text-lg font-bold text-gray-800">{avg > 0 ? avg.toFixed(1) : "—"} / 5</span>
          </div>
        </div>
      </div>

      {details.length === 0 ? (
        <p className="text-center text-sm text-gray-400 py-6">لا توجد تقييمات بعد</p>
      ) : details.map((item, i) => {
        const rating = item.rating != null ? Number(item.rating) : null;
        const message = item.message || item.comment || item.note || item.review || "";
        const type = item.type || "تقييم";
        const typeCls = RATING_TYPE_STYLES[type] || "bg-gray-50 text-gray-600 border border-gray-100";
        const salesName = item.sales?.name || item.sales_name || null;
        const date = item.violation_date || item.created_at;

        return (
          <div key={item.id || i} className="bg-white border border-gray-100 rounded-2xl px-5 py-4 space-y-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${typeCls}`}>{type}</span>
                {date && (
                  <span className="text-xs text-gray-400">{fmtDate(date)}</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {rating != null && Number.isFinite(rating) ? (
                  <>
                    <StarDisplay value={rating} />
                    <span className="text-xs font-semibold text-amber-600">{rating}/5</span>
                  </>
                ) : (
                  <span className="text-xs text-gray-400">بدون نجوم</span>
                )}
              </div>
            </div>
            {message ? (
              <p className="text-sm text-gray-700 text-right leading-relaxed">{message}</p>
            ) : (
              <p className="text-sm text-gray-400 text-right">—</p>
            )}
            {salesName && (
              <p className="text-xs text-gray-500 text-right">
                بواسطة: <span className="font-medium text-gray-700">{salesName}</span>
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function DriverDetailsView({
  driver,
  driverId,
  loading,
  onBack,
  onEditRequest,
  onDeleteRequest,
  onOpenModal,
  statusLabel,
  statusColor,
  statuses = [],
  onStatusChange,
  statusChanging = false,
  violRefreshKey = 0,
  tripsRefreshKey = 0,
  onFinancialRefresh,
}) {
  const [activeTab, setActiveTab] = useState("personal");
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const { can } = usePermissions();
  const canEdit = can(PERMISSIONS.DRIVERS_EDIT);
  const canDelete = can(PERMISSIONS.DRIVERS_DELETE);
  const canChangeStatus = can(PERMISSIONS.DRIVERS_SUSPEND) || can(PERMISSIONS.DRIVERS_EDIT);

  const d = normalizeDriverMedia(driver);
  const driverBanking = useMemo(() => getDriverBankingData(d), [d]);
  const fullName = [d?.name, d?.last_name].filter(Boolean).join(" ");
  const avatarUrl = getDriverAvatarUrl(d);
  const currentStatusId = resolveDriverStatusId(d, statuses);

  const tabs = [
    { id: "personal", label: "المعلومات الشخصية" },
    { id: "trips", label: "سجل الرحلات" },
    { id: "financials", label: "التفاصيل المالية" },
    { id: "financialChanges", label: "سجل التغيرات المالية" },
    { id: "changes", label: "سجل التغيرات" },
    { id: "violations", label: "المخالفات والتنبيهات" },
    { id: "notes", label: "الملاحظات" },
    { id: "ratings", label: "التقييمات" },
  ];

  if (loading) {
    return (
      <div className="flex justify-center py-20" dir="rtl">
        <div className="w-10 h-10 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div dir="rtl" className="w-full space-y-4">
      <button type="button" onClick={onBack} className="flex items-center gap-1.5 text-[#c9a84c] text-sm font-semibold hover:opacity-80">
        <span>العودة إلى السائقين</span>
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
      </button>

      {/* رصيد السائق */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-l from-[#f9f6f0] to-white border border-[#e8dfc8] rounded-2xl px-5 py-4 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab("personal")}
          className={`text-base sm:text-lg font-bold tabular-nums ${
            driverBanking.isDebtor ? "text-red-600" : "text-[#1a5c2e]"
          }`}
        >
          رصيده: {driverBanking.balance.toLocaleString("ar-SA")} ر.س
        </button>
        {canEdit && (
          <button
            type="button"
            onClick={() => setWithdrawOpen(true)}
            className="bg-[#c9a84c] hover:bg-[#b8973f] text-white text-sm font-bold px-6 py-2.5 rounded-xl shadow-sm transition-colors"
          >
            سحب
          </button>
        )}
      </div>

      <DriverWalletWithdrawModal
        isOpen={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        driverId={driverId}
        driverName={fullName}
        driverPhone={d?.phone}
        walletBalance={driverBanking.balance}
        onSuccess={() => {
          onFinancialRefresh?.();
          window.dispatchEvent(new CustomEvent("drivers-list-refresh"));
        }}
      />

      {/* Profile Card */}
      <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
          <button type="button" onClick={() => onOpenModal("alert")} className="bg-blue-600 text-white px-3 py-2 rounded-xl">إرسال تنبيه</button>
          {canChangeStatus && statuses.map((s) => {
            const isCurrent = isSameDriverStatus(currentStatusId, s.id);
            return (
              <button
                key={s.id}
                type="button"
                disabled={isCurrent || statusChanging}
                onClick={() => onStatusChange?.(s.id)}
                className={`px-3 py-2 rounded-xl transition-colors disabled:cursor-not-allowed ${statusButtonClass(s.id, isCurrent)}`}
              >
                {s.name}
              </button>
            );
          })}
          {canEdit && (
          <button type="button" onClick={() => onEditRequest(d)} className="border border-gray-200 text-gray-600 px-3 py-2 rounded-xl">تعديل</button>
          )}
          {canDelete && (
          <button type="button" onClick={() => onDeleteRequest(d)} className="border border-red-200 text-red-500 px-3 py-2 rounded-xl">حذف</button>
          )}
          {canEdit && (
          <button type="button" onClick={() => onOpenModal("assignTrip")} className="bg-neutral-800 text-white px-3 py-2 rounded-xl">+ إسناد رحلة</button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <h2 className="text-xl font-bold text-gray-800">{fullName}</h2>
            <p className="text-xs text-gray-400 mt-1" dir="ltr">{d?.phone}</p>
            <div className="flex gap-2 mt-2 justify-end">
              <span className={`text-xs px-2.5 py-0.5 rounded-full ${statusColor(currentStatusId)}`}>{statusLabel(currentStatusId)}</span>
            </div>
          </div>
          {avatarUrl ? (
            <DriverImage src={avatarUrl} alt={fullName} className="w-14 h-14 rounded-full object-cover border border-gray-200 shrink-0" />
          ) : (
            <div className="w-14 h-14 rounded-full bg-gray-700 text-white flex items-center justify-center text-2xl font-bold shrink-0">{(d?.name || "?")[0]}</div>
          )}
        </div>
      </div>

      {/* Progress */}
      <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-2">
        <div className="flex justify-between text-xs text-gray-500 font-medium">
          <span>{d?.profile_completion || 0}%</span>
          <span>نسبة اكتمال الملف الشخصي</span>
        </div>
        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
          <div className="h-full bg-green-500 rounded-full" style={{ width: `${d?.profile_completion || 0}%` }} />
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-2xl p-2 border border-gray-100 shadow-sm flex gap-4 text-sm font-semibold text-gray-400 overflow-x-auto">
        {tabs.map((tab) => (
          <span
            key={tab.id}
            role="button"
            tabIndex={0}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(e) => e.key === "Enter" && setActiveTab(tab.id)}
            className={`px-3 py-1 cursor-pointer whitespace-nowrap transition-colors ${activeTab === tab.id ? "text-[#c9a84c] border-b-2 border-[#c9a84c]" : "hover:text-gray-700"}`}
          >
            {tab.label}
          </span>
        ))}
      </div>

      {/* Tab content */}
      <div className="mt-2">
        {activeTab === "personal" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-[#c9a84c]">المعلومات الشخصية</h3>
              {[["الاسم", fullName], ["الهاتف", d?.phone], ["العنوان", d?.address], ["الجنسية", d?.nationality], ["البريد", d?.email || "—"], ["الجنس", genderLabel(d?.gender)], ["حالة الحساب", statusLabel(currentStatusId)], ["رقم الحالة", currentStatusId != null ? String(currentStatusId) : "—"]].map(([label, value]) => (
                <div key={label} className="flex justify-between border-b border-gray-50 pb-2 text-sm">
                  <span className="text-gray-400">{label}</span>
                  <span className="text-gray-700 font-medium" dir={label === "الهاتف" ? "ltr" : undefined}>{value || "—"}</span>
                </div>
              ))}
            </div>
            <div className="space-y-4">
              <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-[#c9a84c]">المعلومات المالية</h3>
                {[["اسم البنك", d?.bank_name], ["صاحب الحساب", d?.account_owner || d?.account_holder_name], ["رقم حساب السائق", d?.bank_account_number || d?.driver_bank_account_number], ["الآيبان", d?.iban], ["رصيد المحفظة", `${driverBanking.balance.toLocaleString("ar-SA")} ر.س`], ["الحالة البنكية", driverBanking.bankingStatus]].map(([label, value]) => (
                  <div key={label} className="flex justify-between border-b border-gray-50 pb-2 text-sm">
                    <span className="text-gray-400">{label}</span>
                    <span className="text-gray-700 font-medium" dir={label === "رقم حساب السائق" || label === "الآيبان" ? "ltr" : undefined}>{value || "—"}</span>
                  </div>
                ))}
              </div>
              <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-[#c9a84c]">معلومات السيارة</h3>
                {[["نوع السيارة", d?.car_type], ["موديل السيارة", d?.car_model], ["حجم السيارة", d?.vehicle_size]].map(([label, value]) => (
                  <div key={label} className="flex justify-between border-b border-gray-50 pb-2 text-sm">
                    <span className="text-gray-400">{label}</span>
                    <span className="text-gray-700 font-medium">{value || "—"}</span>
                  </div>
                ))}
                {normalizeMediaUrl(d?.car_image) && (
                  <DriverImage src={d.car_image} alt="صورة السيارة" className="w-full h-32 object-cover rounded-xl mt-2" />
                )}
              </div>
              <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-[#c9a84c]">الوثائق</h3>
                <DriverDocumentsGrid driver={d} />
              </div>
            </div>
          </div>
        )}

        {activeTab === "trips" && (
          <DriverTripsTab driverId={driverId} driverName={fullName} tripsCount={d?.trips_count} totalDues={d?.total_dues} refreshKey={tripsRefreshKey} />
        )}

        {activeTab === "financials" && (
          <DriverFinancialsTab driverId={driverId} refreshKey={tripsRefreshKey} />
        )}

        {activeTab === "financialChanges" && (
          <DriverFinancialChangesTab driverId={driverId} driverPhone={d?.phone} refreshKey={tripsRefreshKey} />
        )}

        {activeTab === "changes" && (
          <DriverActivityChangesTab driverId={driverId} refreshKey={tripsRefreshKey} />
        )}

        {activeTab === "notes" && (
          <DriverNotesTab
            driverId={driverId}
            refreshKey={violRefreshKey}
            onAddNote={() => onOpenModal("addNote")}
          />
        )}

        {activeTab === "violations" && (
          <DriverViolationsTab driverId={driverId} refreshKey={violRefreshKey} />
        )}

        {activeTab === "ratings" && (
          <DriverRatingsTab driverId={driverId} />
        )}
      </div>
    </div>
  );
}
