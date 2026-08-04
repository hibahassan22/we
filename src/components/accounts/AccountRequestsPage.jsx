import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useGlobalSearch } from "../../hooks/useGlobalSearch";
import { filterByGlobalSearch } from "../../lib/searchUtils";
import { fetchMergedApprovedRefunds } from "../../services/refundService";
import RefundHandleModal from "../approvals/RefundHandleModal";

const REQUEST_TYPES = {
  withdrawal: {
    id: "withdrawal",
    label: "سحب",
    title: "طلبات السحب",
    subtitle: "طلبات سحب الأرصدة من السائقين",
    route: "/accounts/requests/withdrawal",
  },
  refund: {
    id: "refund",
    label: "استرداد",
    title: "طلبات الاسترداد",
    subtitle: "طلبات استرداد مبالغ الرحلات",
    route: "/accounts/requests/refund",
  },
};

const fmtMoney = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : "0";
};

const fmtDate = (v) => {
  if (!v) return "—";
  const d = new Date(String(v).replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB");
};

/** بيانات تجريبية لطلبات السحب — تُستبدل لاحقاً بربط API */
const MOCK_WITHDRAWALS = [
  {
    id: "w1",
    driverName: "محمد العتيبي",
    driverPhone: "0501112233",
    amount: 1500,
    method: "تحويل بنكي",
    status: "pending",
    createdAt: "2026-07-20T10:30:00",
    note: "سحب رصيد مستحق",
  },
  {
    id: "w2",
    driverName: "خالد الحربي",
    driverPhone: "0502223344",
    amount: 820,
    method: "كاش",
    status: "approved",
    createdAt: "2026-07-18T14:05:00",
    note: "",
  },
  {
    id: "w3",
    driverName: "يوسف الغامدي",
    driverPhone: "0503334455",
    amount: 2300,
    method: "تحويل بنكي",
    status: "pending",
    createdAt: "2026-07-22T09:15:00",
    note: "طلب سحب جزئي",
  },
];

function StatusBadge({ pending, pendingLabel = "معلق", doneLabel = "تمت المعالجة" }) {
  return (
    <span
      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
        pending ? "bg-amber-100 text-amber-700" : "bg-green-100 text-green-700"
      }`}
    >
      {pending ? pendingLabel : doneLabel}
    </span>
  );
}

function LoadingBlock() {
  return (
    <div className="flex justify-center py-16">
      <div className="w-10 h-10 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

function EmptyBlock({ text }) {
  return <p className="text-center text-gray-400 text-sm py-16 bg-white rounded-2xl border border-gray-100">{text}</p>;
}

function TypeSwitcher({ active }) {
  const navigate = useNavigate();
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-1.5 flex flex-wrap gap-1">
      {Object.values(REQUEST_TYPES).map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => navigate(t.route)}
          className={`flex-1 min-w-[6rem] py-2.5 px-3 rounded-xl text-sm font-semibold transition-all ${
            active === t.id
              ? "bg-[#faf7f0] text-[#9C6402] shadow-sm border border-amber-100"
              : "text-gray-400 hover:text-gray-600 hover:bg-gray-50"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function WithdrawalsList({ rows, loading }) {
  const [filterStatus, setFilterStatus] = useState("");
  const [filterMethod, setFilterMethod] = useState("");

  const methodOptions = useMemo(
    () => [...new Set(rows.map((r) => r.method).filter(Boolean))],
    [rows]
  );

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      const pending = String(r.status).toLowerCase() === "pending";
      if (filterStatus === "pending" && !pending) return false;
      if (filterStatus === "approved" && pending) return false;
      if (filterMethod && r.method !== filterMethod) return false;
      return true;
    });
  }, [rows, filterStatus, filterMethod]);

  if (loading) return <LoadingBlock />;
  if (!rows.length) return <EmptyBlock text="لا توجد طلبات سحب" />;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-right min-w-[900px]">
          <thead>
            <tr className="bg-[#f9f6f0] border-b border-gray-100">
              {["السائق", "الرقم", "المبلغ", "الطريقة", "التاريخ", "الحالة", "ملاحظة"].map((h) => (
                <th key={h} className="px-4 py-3 text-xs font-semibold text-gray-500 whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.map((row) => {
              const pending = String(row.status).toLowerCase() === "pending";
              return (
                <tr key={row.id} className="hover:bg-gray-50/60 transition-colors">
                  <td className="px-4 py-3 font-medium text-gray-800 whitespace-nowrap">{row.driverName}</td>
                  <td className="px-4 py-3 text-gray-500 whitespace-nowrap" dir="ltr">{row.driverPhone}</td>
                  <td className="px-4 py-3 font-semibold text-gray-800 whitespace-nowrap">
                    {fmtMoney(row.amount)} <span className="text-[11px] text-gray-400 font-normal">ر.س</span>
                  </td>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{row.method || "—"}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{fmtDate(row.createdAt)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <StatusBadge pending={pending} doneLabel="معتمد" />
                  </td>
                  <td className="px-4 py-3 text-gray-500 max-w-[220px] truncate">{row.note || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RefundsList({ rows, loading, onRefresh }) {
  const [modal, setModal] = useState(null);

  if (loading) return <LoadingBlock />;
  if (!rows.length) return <EmptyBlock text="لا توجد طلبات استرداد" />;

  return (
    <>
      <div className="space-y-3">
        {rows.map((r) => {
          const status = String(r.status ?? "pending").toLowerCase();
          const pending = status === "pending" || status === "معلق" || status === "بانتظار";
          return (
            <div
              key={r.id ?? `${r.tripId}-${r.created_at}`}
              className="bg-white border border-gray-100 rounded-2xl p-4 text-right space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <StatusBadge pending={pending} pendingLabel="معلق" doneLabel={r.isDriverBalanceRefund ? "معتمد — رصيد سائق" : "تمت المعالجة"} />
                <p className="text-sm font-bold text-gray-800">
                  {r.isDriverBalanceRefund
                    ? `سائق: ${r.driverName ?? r.driverId ?? "—"}`
                    : `رحلة #${r.tripId ?? r.trip_id}`}
                </p>
              </div>
              <p className="text-xs text-gray-500">{r.refund_reason ?? r.reason ?? "—"}</p>
              <p className="text-sm font-semibold text-gray-800">
                {fmtMoney(r.proposed_refund_amount ?? r.proposedAmount)} ر.س
              </p>
              {pending && (
                <button
                  type="button"
                  onClick={() => setModal(r)}
                  className="w-full mt-1 py-2 rounded-xl bg-[#c9a84c] hover:bg-[#b8973d] text-white text-sm font-medium"
                >
                  معالجة طلب الاسترداد
                </button>
              )}
            </div>
          );
        })}
      </div>
      {modal && (
        <RefundHandleModal
          isOpen={!!modal}
          refund={modal}
          onClose={() => setModal(null)}
          onSuccess={() => {
            setModal(null);
            onRefresh?.();
          }}
        />
      )}
    </>
  );
}

export default function AccountRequestsPage() {
  const { type } = useParams();
  const config = REQUEST_TYPES[type];
  const { searchQuery } = useGlobalSearch();

  const [withdrawals, setWithdrawals] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (type === "withdrawal") {
        setWithdrawals(MOCK_WITHDRAWALS);
      } else if (type === "refund") {
        const merged = await fetchMergedApprovedRefunds().catch(() => []);
        setRefunds(Array.isArray(merged) ? merged : []);
      }
    } finally {
      setLoading(false);
    }
  }, [type]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredWithdrawals = useMemo(
    () =>
      filterByGlobalSearch(withdrawals, searchQuery, (r) => [
        r.driverName,
        r.driverPhone,
        r.method,
        r.note,
        String(r.amount),
      ]),
    [withdrawals, searchQuery],
  );

  const filteredRefunds = useMemo(
    () =>
      filterByGlobalSearch(refunds, searchQuery, (r) => [
        r.tripId,
        r.trip_id,
        r.driverName,
        r.driverId,
        r.isDriverBalanceRefund ? "استرداد رصيد" : "",
        r.refund_reason,
        r.reason,
        String(r.proposed_refund_amount ?? r.proposedAmount ?? ""),
      ]),
    [refunds, searchQuery],
  );

  if (!config) {
    return <Navigate to="/accounts/requests/withdrawal" replace />;
  }

  return (
    <div className="w-full space-y-5 pb-8" dir="rtl">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 text-right">
        <h1 className="text-xl font-bold text-gray-800">طلبات — {config.label}</h1>
        <p className="text-xs text-gray-400 mt-0.5">{config.subtitle}</p>
      </div>

      <TypeSwitcher active={config.id} />

      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-gray-800">{config.title}</h3>
        <span className="text-xs text-gray-500 bg-white border border-gray-100 rounded-full px-3 py-1">
          {config.id === "withdrawal" ? filteredWithdrawals.length : filteredRefunds.length} طلب
        </span>
      </div>

      {config.id === "withdrawal" ? (
        <WithdrawalsList rows={filteredWithdrawals} loading={loading} />
      ) : (
        <RefundsList rows={filteredRefunds} loading={loading} onRefresh={load} />
      )}
    </div>
  );
}
