import { useEffect, useRef, useState } from "react";
import { Clock, CheckCircle2, XCircle, PauseCircle, Ban, Activity } from "lucide-react";
import { useToast } from "../../lib/toast";
import AppModal, { ModalField, ModalActions, modalInputClass } from "../ui/AppModal";
import {
  TRIP_STATUS_OPTIONS,
  OFFERED_STATUS_OPTIONS,
  updateTripStatus,
  updateOfferedTrip,
  buildOfferedTripEditForm,
  resolveTripEditStatus,
  isKnslStatusValue,
} from "../../services/tripService.js";
import { isTerminatedTripStatusValue } from "../../lib/tripWithoutStatus.js";
import TripKnslSettlementModal from "./TripKnslSettlementModal.jsx";

const STATUS_ICONS = {
  نشط: { icon: Activity, color: "text-blue-600" },
  "قيد التنفيذ": { icon: Clock, color: "text-blue-600" },
  تمت: { icon: CheckCircle2, color: "text-emerald-500" },
  تم: { icon: CheckCircle2, color: "text-emerald-500" },
  ملغية: { icon: XCircle, color: "text-red-500" },
  متكنسلة: { icon: Ban, color: "text-rose-600" },
  كنسل: { icon: Ban, color: "text-rose-600" },
  معلقة: { icon: PauseCircle, color: "text-amber-600" },
};

const OFFERED_STATUS_ICONS = {
  on_hold: STATUS_ICONS.معلقة,
  pending: STATUS_ICONS.نشط,
  completed: STATUS_ICONS.تمت,
  terminated: STATUS_ICONS.متكنسلة,
  cancelled: STATUS_ICONS.ملغية,
};

export default function TripChangeStatusModal({ isOpen, onClose, trip, onSuccess }) {
  const toast = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selected, setSelected] = useState("نشط");
  const [reason, setReason] = useState("");
  const [knslModalOpen, setKnslModalOpen] = useState(false);
  const originalRef = useRef(null);

  const isOfferedTrip = Boolean(trip?._supportsAddPayment);

  useEffect(() => {
    if (!isOpen || !trip) return;
    originalRef.current = buildOfferedTripEditForm(trip);

    if (isOfferedTrip) {
      setSelected(resolveTripEditStatus(trip));
    } else {
      const current = trip.trip_status ?? trip.status ?? "نشط";
      const known = TRIP_STATUS_OPTIONS.some((o) => o.value === current);
      const legacyMap = {
        "قيد التنفيذ": "نشط",
        تم: "تمت",
        كنسل: "متكنسلة",
        موقوفة: "معلقة",
        معلقة: "معلقة",
        ملغية: "ملغية",
      };
      const resolved = legacyMap[current] ?? current;
      setSelected(
        known ? resolved : TRIP_STATUS_OPTIONS.some((o) => o.value === resolved) ? resolved : "نشط",
      );
    }
    setReason("");
    setKnslModalOpen(false);
  }, [isOpen, trip, isOfferedTrip]);

  const handleSubmit = async () => {
    if (!trip?.id) return;
    if (isKnslStatusValue(selected)) {
      setKnslModalOpen(true);
      return;
    }
    setIsSubmitting(true);
    try {
      if (isOfferedTrip) {
        const result = await updateOfferedTrip(
          trip.id,
          { ...originalRef.current, status: selected },
          originalRef.current,
          trip,
        );
        if (result?.pendingApproval) {
          toast.success(
            result.message
              || "تم إرسال الطلب لمركز الموافقات — بعد الموافقة يُرجع المدفوع لرصيد السائق",
          );
        } else {
          toast.success(result?.message || "تم تغيير حالة الرحلة بنجاح");
        }
        onSuccess?.(result?.trip ?? result);
      } else {
        const updated = await updateTripStatus(trip, selected, reason);
        if (updated?.pendingApproval) {
          toast.success(
            updated.message
              || "تم إرسال الطلب لمركز الموافقات — بعد الموافقة يُرجع المدفوع لرصيد السائق",
          );
        } else if (isTerminatedTripStatusValue(selected)) {
          toast.success("تم تغيير الحالة إلى متكنسلة");
        } else {
          toast.success("تم تغيير حالة الرحلة بنجاح");
        }
        onSuccess?.(updated?.trip ?? updated);
      }
      onClose();
    } catch (err) {
      toast.error(err.message || "فشل تغيير الحالة");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!trip) return null;

  const statusOptions = isOfferedTrip ? OFFERED_STATUS_OPTIONS : TRIP_STATUS_OPTIONS;

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title="تغيير حالة الرحلة"
      subtitle="اختر الحالة الجديدة وأدخل سبب التغيير"
      isSubmitting={isSubmitting}
      size="md"
    >
      <div className="space-y-2 mb-4">
        {statusOptions.map(({ value, label }) => {
          const meta = isOfferedTrip
            ? (OFFERED_STATUS_ICONS[value] ?? STATUS_ICONS.نشط)
            : (STATUS_ICONS[value] ?? STATUS_ICONS.نشط);
          const Icon = meta.icon;
          const isActive = selected === value;
          return (
            <button
              key={value}
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setSelected(value);
                if (isKnslStatusValue(value)) {
                  setKnslModalOpen(true);
                }
              }}
              className={`w-full flex items-center gap-3 border rounded-xl p-3 text-right transition-colors disabled:opacity-50 ${
                isActive ? "border-[#c9a84c] bg-[#fffcf5]" : "border-gray-200 hover:bg-gray-50"
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                  isActive ? "border-[#4a4746]" : "border-gray-300"
                }`}
              >
                {isActive && <span className="w-2 h-2 bg-[#4a4746] rounded-full" />}
              </span>
              <Icon className={`w-5 h-5 ${meta.color}`} />
              <span className="text-sm font-medium text-gray-700">{label}</span>
            </button>
          );
        })}
      </div>
      {(isTerminatedTripStatusValue(selected) || selected === "terminated") && (
        <p className="text-xs text-blue-700 bg-blue-50 border border-blue-100 rounded-xl px-3 py-2 text-right mb-3">
          عند الموافقة في مركز الموافقات يُرجع المبلغ المدفوع (من العمولة) إلى رصيد السائق تلقائياً.
        </p>
      )}
      {!isOfferedTrip && (
        <ModalField label="سبب التغيير">
          <textarea
            rows={3}
            placeholder="سبب التغيير (اختياري)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={`${modalInputClass} resize-none`}
            disabled={isSubmitting}
          />
        </ModalField>
      )}
      <div className="mt-5">
        <ModalActions
          primaryLabel={isKnslStatusValue(selected) ? "متابعة التسوية" : "تأكيد التغيير"}
          onPrimary={handleSubmit}
          onSecondary={onClose}
          isSubmitting={isSubmitting}
        />
      </div>

      <TripKnslSettlementModal
        isOpen={knslModalOpen}
        onClose={() => setKnslModalOpen(false)}
        trip={trip}
        isOfferedTrip={isOfferedTrip}
        reason={reason}
        onSuccess={(updated) => {
          onSuccess?.(updated);
          onClose();
        }}
      />
    </AppModal>
  );
}
