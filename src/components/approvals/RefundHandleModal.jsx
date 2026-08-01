import { useEffect, useState } from "react";
import { useToast } from "../../lib/toast";
import AppModal, { ModalField, modalInputClass } from "../ui/AppModal";
import { REFUND_METHOD_API, REFUND_METHOD_OPTIONS } from "../../lib/refundMethods.js";
import {
  fetchApprovedRefundDrivers,
  handleTripRefund,
  processRefund,
} from "../../services/refundService";

function fmtMoney(v) {
  if (v == null || v === "") return "—";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("ar-SA") : String(v);
}

function InfoRow({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="text-gray-800 text-left break-words">{value ?? "—"}</span>
      <span className="text-gray-500 shrink-0">{label}</span>
    </div>
  );
}

export default function RefundHandleModal({ isOpen, onClose, refund, onSuccess }) {
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [method, setMethod] = useState(REFUND_METHOD_API.company_account);
  const [approvedDrivers, setApprovedDrivers] = useState([]);
  const [submitting, setSubmitting] = useState(null);

  useEffect(() => {
    if (isOpen && refund) {
      setAmount(String(refund.proposedAmount ?? refund.proposed_refund_amount ?? ""));
      setNotes("");
      setMethod(REFUND_METHOD_API.company_account);
    }
  }, [isOpen, refund]);

  useEffect(() => {
    if (!isOpen || method !== REFUND_METHOD_API.another_driver) {
      setApprovedDrivers([]);
      return undefined;
    }
    const ctrl = new AbortController();
    fetchApprovedRefundDrivers(ctrl.signal)
      .then(setApprovedDrivers)
      .catch(() => setApprovedDrivers([]));
    return () => ctrl.abort();
  }, [isOpen, method]);

  if (!refund) return null;

  const tripId = refund.tripId ?? refund.tripNumber ?? refund.trip_id;

  const submitAccept = async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      toast.error("أدخل مبلغ الاسترداد");
      return;
    }

    setSubmitting("accept");
    try {
      const json = await processRefund({
        tripId,
        refundMethod: method,
        refundAmount: value,
        notes,
      });
      toast.success(json?.message || "تم إرسال معالجة الاسترداد لمركز الموافقات");
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err.message || "حدث خطأ أثناء المعالجة");
    } finally {
      setSubmitting(null);
    }
  };

  const submitReject = async () => {
    setSubmitting("reject");
    try {
      await handleTripRefund(tripId, {
        confirmedRefundAmount: 0,
        status: "تم الرفض",
      });
      toast.success("تم رفض طلب الاسترداد");
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err.message || "حدث خطأ أثناء الرفض");
    } finally {
      setSubmitting(null);
    }
  };

  const salesNames = (refund.sales ?? []).map((s) => s.name).filter(Boolean).join("، ");

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title="معالجة طلب استرداد"
      subtitle={`رحلة #${tripId}`}
      isSubmitting={!!submitting}
      size="lg"
      footer={
        <div className="grid grid-cols-2 gap-3 w-full">
          <button
            type="button"
            disabled={!!submitting}
            onClick={submitReject}
            className="flex items-center justify-center gap-2 bg-red-500 hover:bg-red-600 text-white text-sm font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
          >
            {submitting === "reject" ? "جارٍ الرفض..." : "رفض الطلب"}
          </button>
          <button
            type="button"
            disabled={!!submitting}
            onClick={submitAccept}
            className="flex items-center justify-center gap-2 bg-green-500 hover:bg-green-600 text-white text-sm font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
          >
            {submitting === "accept" ? "جارٍ الإرسال..." : "إرسال للموافقة"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="bg-gray-50 rounded-xl p-4 space-y-2.5">
          <InfoRow label="السائق" value={refund.driverName} />
          <InfoRow label="هاتف السائق" value={refund.driverNumber} />
          <InfoRow
            label="المسار"
            value={[refund.from, refund.to].filter(Boolean).join(" → ")}
          />
          <InfoRow label="المبلغ المدفوع" value={`${fmtMoney(refund.amountPaid)} ر.س`} />
          <InfoRow label="إجمالي الرحلة" value={`${fmtMoney(refund.totalPrice)} ر.س`} />
          <InfoRow label="المبلغ المقترح" value={`${fmtMoney(refund.proposedAmount)} ر.س`} />
          {salesNames && <InfoRow label="المبيعات" value={salesNames} />}
        </div>

        <div className="bg-amber-50 border border-amber-100 rounded-xl p-4">
          <p className="text-xs font-semibold text-amber-700 text-right mb-1">سبب الاسترداد</p>
          <p className="text-sm text-gray-700 text-right leading-relaxed">{refund.reason ?? refund.refund_reason ?? "—"}</p>
        </div>

        <ModalField label="طريقة الاسترداد" required>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className={modalInputClass}
            disabled={!!submitting}
          >
            {REFUND_METHOD_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </ModalField>

        {method === REFUND_METHOD_API.another_driver && approvedDrivers.length > 0 && (
          <div className="bg-gray-50 rounded-xl p-3 text-xs text-right space-y-1">
            <p className="font-semibold text-gray-600">معتمدون سابقاً (سائق آخر)</p>
            {approvedDrivers.map((r) => (
              <p key={`${r.requestId}-${r.tripId}`} className="text-gray-700">
                #{r.tripId} — {r.driverName} — {fmtMoney(r.refundAmount)} ر.س
              </p>
            ))}
          </div>
        )}

        <ModalField label="مبلغ الاسترداد (ر.س)" required>
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="ادخل المبلغ"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={modalInputClass}
            disabled={!!submitting}
            dir="ltr"
          />
        </ModalField>

        <ModalField label="ملاحظات">
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={`${modalInputClass} resize-none`}
            disabled={!!submitting}
          />
        </ModalField>
      </div>
    </AppModal>
  );
}
