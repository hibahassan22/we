import { useEffect, useState } from "react";

import { Landmark, Users } from "lucide-react";

import { useToast } from "../../lib/toast";

import AppModal, { ModalField, ModalActions, modalInputClass } from "../ui/AppModal";

import {

  DRIVER_BALANCE_REFUND_OPTIONS,

  REFUND_METHOD_API,

} from "../../lib/refundMethods.js";

import { submitDriverRefundRequest } from "../../services/refundService.js";



const METHOD_ICONS = {

  [REFUND_METHOD_API.company_account]: { icon: Landmark, color: "text-blue-500", bg: "bg-blue-50" },

  [REFUND_METHOD_API.another_driver]: { icon: Users, color: "text-amber-500", bg: "bg-amber-50" },

};



function fmtMoney(v) {

  const n = Number(v);

  return Number.isFinite(n) ? n.toLocaleString("ar-SA") : "—";

}



function InfoRow({ label, value }) {

  return (

    <div className="flex items-start justify-between gap-3 text-sm">

      <span className="text-gray-800 text-left break-words" dir={label === "هاتف السائق" ? "ltr" : undefined}>

        {value ?? "—"}

      </span>

      <span className="text-gray-500 shrink-0">{label}</span>

    </div>

  );

}



export default function DriverWalletWithdrawModal({

  isOpen,

  onClose,

  driverId,

  driverName,

  driverPhone,

  walletBalance,

  onSuccess,

}) {

  const toast = useToast();

  const [method, setMethod] = useState(null);

  const [amount, setAmount] = useState("");

  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);



  useEffect(() => {

    if (!isOpen) return;

    setMethod(null);

    setAmount("");

    setNotes("");

  }, [isOpen, driverId]);



  const handleSubmit = async () => {

    if (!method) {

      toast.error("اختر طريقة الاسترداد");

      return;

    }

    const value = Number(amount);

    if (!Number.isFinite(value) || value <= 0) {

      toast.error("أدخل مبلغ الاسترداد");

      return;

    }

    const available = Number(walletBalance);

    if (Number.isFinite(available) && available > 0 && value > available) {

      toast.error("المبلغ أكبر من الرصيد المتاح");

      return;

    }



    setSubmitting(true);

    try {

      const json = await submitDriverRefundRequest({

        driverId,

        refundMethod: method,

        refundAmount: value,

        notes,

      });

      toast.success(json?.message || "تم إرسال طلب الاسترداد لمركز الموافقات");

      onSuccess?.();

      onClose();

    } catch (err) {

      toast.error(err.message || "حدث خطأ أثناء إرسال الطلب");

    } finally {

      setSubmitting(false);

    }

  };



  return (

    <AppModal

      isOpen={isOpen}

      onClose={onClose}

      title="معالجة استرداد"

      subtitle={driverName ? `السائق: ${driverName} — يُرسل الطلب لمركز الموافقات` : "يُرسل الطلب لمركز الموافقات"}

      isSubmitting={submitting}

      size="lg"

    >

      <div className="space-y-4">

        <div className="bg-gray-50 rounded-xl p-4 space-y-2.5">

          <InfoRow label="السائق" value={driverName} />

          <InfoRow label="هاتف السائق" value={driverPhone} />

          <InfoRow label="الرصيد الحالي" value={`${fmtMoney(walletBalance)} ر.س`} />

        </div>



        <div className="grid gap-2.5">

          {DRIVER_BALANCE_REFUND_OPTIONS.map((m) => {

            const meta = METHOD_ICONS[m.value] ?? METHOD_ICONS[REFUND_METHOD_API.company_account];

            const Icon = meta.icon;

            const active = method === m.value;

            return (

              <button

                key={m.value}

                type="button"

                disabled={submitting}

                onClick={() => setMethod(m.value)}

                className={`w-full flex items-center gap-3 p-4 rounded-xl border transition-colors text-right disabled:opacity-50 ${

                  active

                    ? "border-[#c9a84c] bg-amber-50/60 ring-1 ring-[#c9a84c]/30"

                    : "border-gray-200 hover:border-[#c9a84c] hover:bg-amber-50/40"

                }`}

              >

                <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${meta.bg}`}>

                  <Icon className={`w-5 h-5 ${meta.color}`} />

                </div>

                <div className="flex-1">

                  <p className="text-sm font-semibold text-gray-800">{m.label}</p>

                  <p className="text-xs text-gray-400 mt-0.5">{m.desc}</p>

                </div>

                <span

                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${

                    active ? "border-[#c9a84c] bg-[#c9a84c]" : "border-gray-300"

                  }`}

                >

                  {active && (

                    <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">

                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />

                    </svg>

                  )}

                </span>

              </button>

            );

          })}

        </div>



        {method && (

          <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">

            <ModalField label="مبلغ الاسترداد (ر.س)" required>

              <input

                type="number"

                min="0"

                step="0.01"

                placeholder="ادخل المبلغ"

                value={amount}

                onChange={(e) => setAmount(e.target.value)}

                className={modalInputClass}

                disabled={submitting}

                dir="ltr"

                autoFocus

              />

            </ModalField>



            <ModalField label="ملاحظات" hint="اختياري">

              <textarea

                rows={2}

                placeholder="أضف ملاحظة (اختياري)"

                value={notes}

                onChange={(e) => setNotes(e.target.value)}

                className={`${modalInputClass} resize-none`}

                disabled={submitting}

              />

            </ModalField>

          </div>

        )}

      </div>



      <div className="mt-5">

        <ModalActions

          primaryLabel="إرسال لمركز الموافقات"

          onPrimary={handleSubmit}

          onSecondary={onClose}

          isSubmitting={submitting}

          primaryDisabled={!method || !amount}

        />

      </div>

    </AppModal>

  );

}


