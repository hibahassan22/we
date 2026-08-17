import { useState, useEffect, useCallback, useMemo } from "react";
import { useToast } from "../lib/toast";
import { ConfirmModal } from "./ui/AppModal";
import BrokerFormModal from "./brokers/BrokerFormModal.jsx";
import BrokerDetailsView from "./brokers/BrokerDetailsView.jsx";
import { fetchBrokers, fetchBrokerById, deleteBroker } from "../services/brokerService.js";
import { usePermissions } from "../hooks/usePermissions.js";
import { API_PERM } from "../lib/apiPermissionIds.js";
import { useGlobalSearch } from "../hooks/useGlobalSearch";
import { filterByGlobalSearch } from "../lib/searchUtils";
import { bannerImage } from "../lib/images.js";
import { exportToExcel } from "../lib/exportExcel.js";
import ExportColumnsModal from "./ExportColumnsModal.jsx";
import ColVisibilityToggle from "./ui/ColVisibilityToggle";
import DateRangeFilter, { filterByDateRange } from "./ui/DateRangeFilter";

const PAGE_SIZE = 4;

const EXPORT_COLUMNS = [
  { key: "name",            label: "الاسم" },
  { key: "broker_code",     label: "كود الوسيط" },
  { key: "commission",      label: "العمولة" },
  { key: "commission_type", label: "نوع العمولة" },
  { key: "balance",         label: "الرصيد" },
  { key: "completed_trips", label: "الرحلات المكتملة" },
  { key: "active_trips",    label: "الرحلات النشطة" },
  { key: "trips_count",     label: "إجمالي الرحلات" },
  { key: "clients_count",   label: "إجمالي العملاء" },
  { key: "phone",           label: "الهاتف" },
  { key: "identity_number", label: "رقم الهوية" },
];

const COL_LABEL_MAP = Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.key, c.label]));

const Spinner = () => (
  <div className="flex items-center justify-center py-20">
    <div className="w-10 h-10 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
  </div>
);

function Avatar({ name }) {
  const letter = (name || "و").trim().charAt(0) || "و";
  return (
    <div className="w-9 h-9 rounded-full bg-[#c9a84c]/15 text-[#c9a84c] flex items-center justify-center text-sm font-bold shrink-0">
      {letter}
    </div>
  );
}

function fmtMoney(n) {
  const num = Number(n) || 0;
  return `${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ر.س`;
}

const ActionIcons = ({ onDelete, onEdit, onView, canDelete, canEdit, canView }) => (
  <div className="flex items-center gap-1.5 justify-start">
    {canView && (
      <button type="button" onClick={onView} className="p-1.5 text-gray-400 hover:text-gray-700" title="عرض">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
      </button>
    )}
    {canEdit && (
      <button type="button" onClick={onEdit} className="p-1.5 text-gray-400 hover:text-blue-600" title="تعديل">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
        </svg>
      </button>
    )}
    {canDelete && (
      <button type="button" onClick={onDelete} className="p-1.5 text-red-400 hover:text-red-600" title="حذف">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
        </svg>
      </button>
    )}
  </div>
);

const BROKERS_COLUMNS = [
  { key: "name",            label: "الاسم" },
  { key: "broker_code",     label: "كود الوسيط" },
  { key: "commission",      label: "العمولة" },
  { key: "balance",         label: "الرصيد" },
  { key: "completed_trips", label: "الرحلات المكتملة" },
  { key: "active_trips",    label: "الرحلات النشطة" },
  { key: "trips_count",     label: "رحلات" },
  { key: "clients_count",   label: "إجمالي العملاء" },
];

export default function BrokersPage() {
  const toast = useToast();
  const { canId } = usePermissions();
  const { searchQuery } = useGlobalSearch();
  const [exportOpen, setExportOpen] = useState(false);
  const [hiddenCols, setHiddenCols] = useState(new Set());
  const toggleCol = (key) => setHiddenCols((prev) => {
    const next = new Set(prev); next.has(key) ? next.delete(key) : next.add(key); return next;
  });

  const canViewDetails = canId(API_PERM.BROKER_DETAILS);
  const canCreate = canId(API_PERM.BROKER_ADD);
  const canEdit = canId(API_PERM.BROKER_UPDATE);
  const canDelete = canId(API_PERM.BROKER_DELETE);

  const [brokers, setBrokers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [selectedBroker, setSelectedBroker] = useState(null);
  const [modalState, setModalState] = useState({ type: null, broker: null });
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [filterCommType, setFilterCommType] = useState("");
  const [filterDateRange, setFilterDateRange] = useState("");

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchBrokers();
      setBrokers(list);
    } catch (e) {
      setError(e.message || "فشل تحميل الوسطاء");
      toast.error("فشل تحميل الوسطاء");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const filtered = useMemo(() => {
    const bySearch = filterByGlobalSearch(brokers, searchQuery, (b) => [
      b.name,
      b.broker_code,
      b.phone,
      b.email,
      b.address,
    ]);
    return bySearch.filter((b) => {
      if (filterCommType && b.commission_type !== filterCommType) return false;
      return true;
    });
  }, [brokers, searchQuery, filterCommType]);

  const filteredFinal = useMemo(
    () => filterByDateRange(filtered, filterDateRange, (b) => b.created_at ?? b.createdAt),
    [filtered, filterDateRange]
  );

  useEffect(() => {
    setPage(1);
  }, [searchQuery, filterCommType, filterDateRange]);

  const totalPages = Math.max(1, Math.ceil(filteredFinal.length / PAGE_SIZE));
  const paginated = filteredFinal.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const rangeFrom = filteredFinal.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeTo = Math.min(page * PAGE_SIZE, filteredFinal.length);

  const closeModal = () => setModalState({ type: null, broker: null });

  const handleExport = (keys) => {
    const visibleKeys = keys.filter((k) => !hiddenCols.has(k));
    const rows = filteredFinal.map((b) => {
      const full = {
        name: b.name,
        broker_code: b.broker_code,
        commission: b.commission_type === "نقدي" ? `${b.commission} SR` : `${b.commission}%`,
        commission_type: b.commission_type,
        balance: b.balance,
        completed_trips: b.completed_trips,
        active_trips: b.active_trips ?? 0,
        trips_count: b.trips_count,
        clients_count: b.clients_count,
        phone: b.phone,
        identity_number: b.identity_number,
      };
      const row = {};
      for (const k of visibleKeys) row[COL_LABEL_MAP[k] ?? k] = full[k] ?? "";
      return row;
    });
    exportToExcel(rows, "قائمة_الوسطاء", "الوسطاء");
  };

  const openBrokerDetails = async (broker) => {
    if (!broker?.id || !canViewDetails) return;
    setSelectedBroker(broker);
    try {
      const detail = await fetchBrokerById(broker.id);
      if (detail) setSelectedBroker(detail);
    } catch (e) {
      toast.error(e.message || "فشل تحميل تفاصيل الوسيط");
    }
  };

  const executeDelete = async () => {
    if (!modalState.broker?.id) return;
    setDeleteLoading(true);
    try {
      await deleteBroker(modalState.broker.id);
      toast.success("تم حذف الوسيط");
      if (selectedBroker && String(selectedBroker.id) === String(modalState.broker.id)) {
        setSelectedBroker(null);
      }
      closeModal();
      fetchList();
    } catch (e) {
      toast.error(e.message || "فشل الحذف");
    } finally {
      setDeleteLoading(false);
    }
  };

  if (selectedBroker) {
    return (
      <>
        <BrokerDetailsView
          broker={selectedBroker}
          onBack={() => setSelectedBroker(null)}
          onEdit={(b) => canEdit && setModalState({ type: "edit", broker: b })}
          onDelete={(b) => canDelete && setModalState({ type: "delete", broker: b })}
          canEdit={canEdit}
          canDelete={canDelete}
        />
        <BrokerFormModal
          isOpen={modalState.type === "edit" && canEdit}
          onClose={closeModal}
          brokerData={modalState.broker}
          onSaved={(saved) => {
            fetchList();
            if (saved) setSelectedBroker((prev) => (prev ? { ...prev, ...saved } : saved));
          }}
          onToast={(t, m) => toast[t](m)}
        />
        <ConfirmModal
          isOpen={modalState.type === "delete"}
          onClose={closeModal}
          onConfirm={executeDelete}
          title="حذف الوسيط"
          message={`هل تريد حذف الوسيط «${modalState.broker?.name}»؟`}
          confirmLabel="حذف"
          isSubmitting={deleteLoading}
        />
      </>
    );
  }

  return (
    <div className="w-full space-y-4" dir="rtl">
      <div className="bg-white rounded-xl px-5 py-3 border border-gray-200/60 shadow-sm text-right flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#c9a84c]">إدارة الوسطاء</h1>
          <p className="text-xs text-gray-400 mt-0.5">إدارة ومتابعة الوسطاء والعمولات</p>
        </div>
        <button
          type="button"
          onClick={() => setExportOpen(true)}
          disabled={loading || !filteredFinal.length}
          className="flex items-center gap-1.5 shrink-0 px-4 py-2 bg-[#c9a84c] hover:bg-[#b8973d] rounded-xl text-sm font-bold text-white disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          تصدير Excel
        </button>
      </div>

      <div className="relative bg-gradient-to-l from-[#b88121] to-[#dca43b] rounded-2xl overflow-hidden min-h-[150px] flex items-center justify-between px-8 shadow-sm">
        <div className="absolute left-4 bottom-0 h-[90%] w-1/3 max-w-[160px] pointer-events-none flex items-end">
          <img src={bannerImage} alt="" className="h-full w-full object-contain object-bottom drop-shadow-md" />
        </div>
        <div className="z-10 text-white text-right">
          <h2 className="text-5xl font-extrabold">
            {filteredFinal.length} <span className="text-2xl font-normal">وسيط</span>
          </h2>
          <p className="text-sm opacity-80 mt-1">عدد الوسطاء المسجلين</p>
          <button
            type="button"
            onClick={() => canCreate && setModalState({ type: "add", broker: null })}
            disabled={!canCreate}
            className="mt-4 flex items-center gap-2 bg-white text-[#b88121] text-sm font-semibold px-5 py-2 rounded-full shadow hover:bg-amber-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            إضافة وسيط جديد
          </button>
        </div>
      </div>

      <div className="bg-[#faf8f4] rounded-2xl shadow-sm overflow-hidden border border-[#f0e9dc]">
        {/* Filter bar */}
        <div className="px-5 py-3 border-b border-[#f0e9dc] flex flex-wrap items-end gap-3 justify-between">
          <div className="flex flex-wrap items-end gap-3">
          <DateRangeFilter value={filterDateRange} onChange={setFilterDateRange} />
          <div className="flex flex-col gap-1.5 min-w-[160px]">
            <label className="text-xs text-gray-500 font-semibold">نوع العمولة</label>
            <div className="relative">
              <select value={filterCommType} onChange={(e) => setFilterCommType(e.target.value)}
                className="w-full h-9 border border-[#e8dfd0] rounded-xl pr-3 pl-8 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right appearance-none text-gray-700">
                <option value="">الكل</option>
                <option value="نقدي">نقدي (SR)</option>
                <option value="نسبة مئوية">نسبة (%)</option>
              </select>
              <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
              </div>
            </div>
          </div>
          {filterCommType && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-transparent select-none">.</label>
              <button type="button" onClick={() => setFilterCommType("")}
                className="h-9 px-4 rounded-xl border border-red-200 text-red-500 text-xs font-bold hover:bg-red-50 transition-colors">
                مسح
              </button>
            </div>
          )}
          </div>
          <div className="flex flex-col gap-1.5 mr-auto">
            <label className="text-xs text-transparent select-none">.</label>
            <ColVisibilityToggle columns={BROKERS_COLUMNS} hidden={hiddenCols} onToggle={toggleCol} />
          </div>
        </div>
        {loading ? (
          <Spinner />
        ) : error ? (
          <p className="text-center text-red-500 text-sm py-10">{error}</p>
        ) : paginated.length === 0 ? (
          <p className="text-center text-gray-400 text-sm py-10">لا توجد نتائج تطابق البحث</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr className="bg-[#f3eee4] border-b border-[#e8dfd0]">
                  {BROKERS_COLUMNS.filter((c) => !hiddenCols.has(c.key)).map((col) => (
                    <th key={col.key} className="px-4 py-3.5 text-xs font-semibold text-gray-500 whitespace-nowrap">
                      {col.label}
                    </th>
                  ))}
                  <th className="px-4 py-3.5 text-xs font-semibold text-gray-500 whitespace-nowrap">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((broker) => {
                  const vis = new Set(BROKERS_COLUMNS.filter((c) => !hiddenCols.has(c.key)).map((c) => c.key));
                  return (
                    <tr key={broker.id} className="border-b border-[#f0e9dc] bg-white/70 hover:bg-white transition-colors">
                      {vis.has("name") && <td className="px-4 py-3.5"><div className="flex items-center gap-2.5"><Avatar name={broker.name} /><span className="font-medium text-gray-800">{broker.name}</span></div></td>}
                      {vis.has("broker_code") && <td className="px-4 py-3.5 text-gray-600 font-mono text-xs" dir="ltr">{broker.broker_code}</td>}
                      {vis.has("commission") && <td className="px-4 py-3.5"><span className="text-[#c9a84c] font-bold">{broker.commission_type === "نقدي" ? `${Number(broker.commission).toLocaleString("en-US")} SR` : `${broker.commission}%`}</span></td>}
                      {vis.has("balance") && <td className="px-4 py-3.5 text-gray-700 whitespace-nowrap font-medium">{fmtMoney(broker.balance)}</td>}
                      {vis.has("completed_trips") && <td className="px-4 py-3.5"><span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-green-50 text-green-700">{broker.completed_trips} مكتملة</span></td>}
                      {vis.has("active_trips") && <td className="px-4 py-3.5"><span className="inline-flex items-center justify-center min-w-7 h-7 px-2 rounded-full text-xs font-bold bg-amber-50 text-[#b88121]">{broker.active_trips ?? 0}</span></td>}
                      {vis.has("trips_count") && <td className="px-4 py-3.5"><span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-sky-50 text-sky-600">{broker.trips_count}</span></td>}
                      {vis.has("clients_count") && <td className="px-4 py-3.5 text-gray-700 font-medium">{broker.clients_count}</td>}
                      <td className="px-4 py-3.5">
                        <ActionIcons
                          canView={canViewDetails}
                          canEdit={canEdit}
                          canDelete={canDelete}
                          onView={() => openBrokerDetails(broker)}
                          onEdit={() => setModalState({ type: "edit", broker })}
                          onDelete={() => setModalState({ type: "delete", broker })}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && filteredFinal.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-[#e8dfd0] bg-[#faf8f4]">
            <p className="text-xs text-gray-500 order-2 sm:order-1">
              عرض {rangeFrom}-{rangeTo} من أصل {filteredFinal.length} وسطاء
            </p>
            <div className="flex items-center gap-1 text-xs text-gray-600 order-1 sm:order-2" dir="ltr">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="p-1.5 bg-white border border-gray-200 rounded hover:bg-gray-50 disabled:opacity-40"
              >
                <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  className={`w-7 h-7 rounded font-bold transition-colors ${
                    page === n
                      ? "bg-[#b88121] text-white shadow-sm"
                      : "bg-white border border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="p-1.5 bg-white border border-gray-200 rounded hover:bg-gray-50 disabled:opacity-40"
              >
                <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </div>

      <BrokerFormModal
        isOpen={(modalState.type === "add" && canCreate) || (modalState.type === "edit" && canEdit)}
        onClose={closeModal}
        brokerData={modalState.type === "edit" ? modalState.broker : null}
        onSaved={fetchList}
        onToast={(t, m) => toast[t](m)}
      />
      <ConfirmModal
        isOpen={modalState.type === "delete"}
        onClose={closeModal}
        onConfirm={executeDelete}
        title="حذف الوسيط"
        message={`هل تريد حذف الوسيط «${modalState.broker?.name}»؟`}
        confirmLabel="حذف"
        isSubmitting={deleteLoading}
      />
      <ExportColumnsModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        columns={EXPORT_COLUMNS}
        onExport={handleExport}
        title="تصدير الوسطاء"
      />
    </div>
  );
}
