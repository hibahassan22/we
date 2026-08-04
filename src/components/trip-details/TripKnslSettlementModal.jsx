import { useEffect, useMemo, useState } from "react";
import AppModal, { ModalField, ModalActions, modalInputClass } from "../ui/AppModal";
import { getTripPlannedDuration, getTripAchievedDuration } from "../../lib/tripDurationUtils.js";
import { submitTripKnslStatus } from "../../services/tripService.js";
import { useToast } from "../../lib/toast";

function formatMoney(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("ar-SA") : "—";
}

function parseAmountInput(v) {
  const n = Number(String(v ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

const MONEY_EPS = 0.01;

const readOnlyClass = `${modalInputClass} bg-gray-50 text-gray-700`;

/**
 * نموذج تسوية رحلة «متكنسلة»
 */
export default function TripKnslSettlementModal({
  isOpen,
  onClose,
  trip,
  isOfferedTrip,
  reason = "",
  onSuccess,
}) {
  const toast = useToast();
  const [collectedAmount, setCollectedAmount] = useState("");
  const [newCommission, setNewCommission] = useState("");
  const [nextPaymentDate, setNextPaymentDate] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const planned = useMemo(() => getTripPlannedDuration(trip), [trip]);
  const achieved = useMemo(() => getTripAchievedDuration(trip), [trip]);

  const agreedAmount = Number(trip?.total_price ?? 0);
  /** المدفوع من العمولة (ما دُفع للسائق/من العمولة) */
  const commissionPaid = Number(trip?.amount_paid ?? trip?.paid_amount ?? 0);
  const oldCommission = Number(trip?.our_commission ?? trip?.commission ?? 0);

  const newCommNum = parseAmountInput(newCommission);
  const hasNewCommission = newCommission !== "" && Number.isFinite(newCommNum);

  /** المتبقي من العمولة الجديدة بعد المدفوع */
  const remainingFromNewCommission = hasNewCommission
    ? Math.max(0, newCommNum - commissionPaid)
    : null;

  const isSettlement =
    hasNewCommission && Math.abs(commissionPaid - newCommNum) < MONEY_EPS;
  const needsNextPayment = hasNewCommission && commissionPaid < newCommNum - MONEY_EPS;
  const needsWalletRefund = hasNewCommission && commissionPaid > newCommNum + MONEY_EPS;
  const walletRefundAmount = needsWalletRefund ? commissionPaid - newCommNum : 0;

  useEffect(() => {
    if (!isOpen) return;
    setCollectedAmount("");
    setNewCommission("");
    setNextPaymentDate("");
  }, [isOpen, trip?.id]);

  const runSubmit = async (action) => {
    if (!trip?.id) return;
    if (collectedAmount === "" || !hasNewCommission) {
      toast.error("أدخل المبلغ المحصل والعمولة الجديدة");
      return;
    }
    if (action === "next_payment" && !nextPaymentDate) {
      toast.error("حدد تاريخ الدفعة القادمة");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await submitTripKnslStatus(trip, {
        isOfferedTrip,
        collectedAmount: parseAmountInput(collectedAmount),
        newCommission: newCommNum,
        action,
        nextPaymentDate,
        nextPaymentAmount: remainingFromNewCommission ?? 0,
        walletRefundAmount,
        reason,
      });
      toast.success(result?.message || "تم تسجيل حالة متكنسلة بنجاح");
      onSuccess?.(result?.trip ?? result);
      onClose();
    } catch (err) {
      toast.error(err.message || "فشل حفظ التسوية");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!trip) return null;

  let primaryLabel = "تأكيد";
  let primaryAction = () => runSubmit("settlement");
  if (isSettlement) {
    primaryLabel = "تسوية";
    primaryAction = () => runSubmit("settlement");
  } else if (needsNextPayment) {
    primaryLabel = "تأكيد الدفعة القادمة";
    primaryAction = () => runSubmit("next_payment");
  } else if (needsWalletRefund) {
    primaryLabel = "تأكيد وإرجاع الفرق للمحفظة";
    primaryAction = () => runSubmit("wallet_refund");
  }

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title="تسوية رحلة متكنسلة"
      subtitle="المدة الفعلية والمحققة ومبالغ التسوية"
      isSubmitting={isSubmitting}
      size="md"
      zIndex={10050}
    >
      <div className="space-y-4">
        <ModalField label="المدة الفعلية">
          <p className="text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-right">
            {planned.label}
          </p>
        </ModalField>

        <ModalField label="المدة المحققة">
          <p className="text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-right">
            {achieved.label}
          </p>
        </ModalField>

        <ModalField label="مبلغ الرحلة المتفق عليه">
          <input type="text" readOnly value={`${formatMoney(agreedAmount)} ر.س`} className={readOnlyClass} />
        </ModalField>

        <ModalField label="المبلغ المحصل" required>
          <input
            type="number"
            min="0"
            step="0.01"
            value={collectedAmount}
            onChange={(e) => setCollectedAmount(e.target.value)}
            className={modalInputClass}
            disabled={isSubmitting}
            placeholder="0"
          />
        </ModalField>

        <ModalField label="المدفوع (من العمولة)">
          <input
            type="text"
            readOnly
            value={`${formatMoney(commissionPaid)} ر.س`}
            className={readOnlyClass}
          />
        </ModalField>

        <ModalField label="العمولة القديمة">
          <input type="text" readOnly value={`${formatMoney(oldCommission)} ر.س`} className={readOnlyClass} />
        </ModalField>

        <ModalField label="العمولة الجديدة" required hint="تُقارن بالمدفوع لتحديد التسوية أو الدفعة القادمة">
          <input
            type="number"
            min="0"
            step="0.01"
            value={newCommission}
            onChange={(e) => setNewCommission(e.target.value)}
            className={modalInputClass}
            disabled={isSubmitting}
            placeholder={oldCommission ? String(oldCommission) : "0"}
          />
        </ModalField>

        {needsNextPayment && remainingFromNewCommission != null && (
          <>
            <ModalField
              label="الدفعة القادمة"
              hint="المتبقي من العمولة الجديدة (العمولة الجديدة − المدفوع)"
            >
              <input
                type="text"
                readOnly
                value={`${formatMoney(remainingFromNewCommission)} ر.س`}
                className={`${readOnlyClass} font-semibold`}
              />
            </ModalField>
            <ModalField label="تاريخ الدفعة القادمة" required>
              <input
                type="date"
                value={nextPaymentDate}
                onChange={(e) => setNextPaymentDate(e.target.value)}
                className={modalInputClass}
                disabled={isSubmitting}
              />
            </ModalField>
          </>
        )}

        {needsWalletRefund && (
          <p className="text-xs text-blue-700 bg-blue-50 border border-blue-100 rounded-xl px-3 py-2 text-right">
            يوجد زيادة مدفوعة عن العمولة الجديدة بمقدار{" "}
            <strong>{formatMoney(walletRefundAmount)} ر.س</strong> — يُرسل للسيرفر المحصل والعمولة الجديدة فقط،
            والإرجاع للمحفظة يُحسب من الفرق بين المدفوع والعمولة الجديدة.
          </p>
        )}
      </div>

      <div className="mt-5">
        <ModalActions
          primaryLabel={primaryLabel}
          onPrimary={primaryAction}
          onSecondary={onClose}
          isSubmitting={isSubmitting}
          primaryDisabled={!hasNewCommission || collectedAmount === ""}
        />
      </div>
    </AppModal>
  );
}
