import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Upload } from "lucide-react";
import { toast } from "../lib/toast";
import AppModal, { ModalField, modalInputClass } from "./ui/AppModal";
import { addTripPayment, fetchTripDetailsById } from "../services/tripService.js";
import { fetchAllDrivers } from "../services/driverSaleChatService.js";
import { fetchBanks, applyBankSelection, getActiveBanks } from "../services/bankService.js";
import BankReadOnlyFields from "./ui/BankReadOnlyFields.jsx";
import DriverFormModal from "./drivers/DriverFormModal.jsx";
import { usePermissions } from "../hooks/usePermissions.js";
import { PERMISSIONS } from "../lib/permissions.js";
import { getDriverBankAccount } from "../lib/driverUtils.js";
import { getDriverBankingData, bankingStatusFromBalance, isWalletBalanceDebtor, saveDriverBankingData, extractWalletBalanceFromResponse, parseWalletBalance, mergeDriverFinancialFields } from "../lib/driverBanking.js";
import { fetchDriverById } from "../lib/driverStatuses.js";
import {
  fetchUnpaidApprovedPaymentRequests,
  listApprovedBrokerRecipients,
  listApprovedRefundRecipients,
} from "../services/brokerService.js";
import { fetchApiActorContext } from "../lib/assignmentContext.js";
import { phonesMatchSearch } from "../lib/phoneValidation.js";

const readOnlyInputClass = `${modalInputClass} bg-gray-50 text-gray-600 cursor-not-allowed`;

const createEmptyForm = (totalPrice = "") => ({
  total_price: totalPrice,
  our_commission: "",
  amount_paid: "",
  recipient_type: "",
  transfer_method: "",
  driver_id: "",
  sender_driver_id: "",
  recipient_driver_id: "",
  trip_edit_request_id: "",
  recipient_mode: "",
  cash_recipient_name: "",
  custom_sender_name: "",
  account_number: "",
  recipient_account: "",
  bank_id: "",
  bank_name: "",
  commission_transfer_date: "",
  payment_note: "",
  next_payment_date: "",
  next_payment_amount: "",
  is_settlement: false,
  transfer_image: null,
  driver_balance: "",
  driver_banking_status: "",
});

function getDriverName(driver) {
  return [driver?.name, driver?.last_name].filter(Boolean).join(" ").trim() || "—";
}

function getDriverPhone(driver) {
  return String(driver?.phone ?? "").trim();
}

function formatPaymentMoney(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("ar-SA") : "—";
}

/** متبقي العمولة بعد المدفوع سابقاً + دفعة النموذج الحالية */
function commissionRemaining(commission, paidSoFar, paidThisTime = 0) {
  const cap = Number(commission) || 0;
  const prior = Number(paidSoFar) || 0;
  const chunk = Number(paidThisTime) || 0;
  return Math.max(0, cap - prior - chunk);
}

function matchesDriverSearch(driver, query, labelFn = getDriverName) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const name = labelFn(driver).toLowerCase();
  return name.includes(q) || phonesMatchSearch(getDriverPhone(driver), q);
}

function DriverSearchSelect({
  drivers,
  value,
  onChange,
  loading,
  disabled,
  placeholder = "ابحث بالاسم أو الرقم...",
  canAddDriver = false,
  onAddDriver,
  emptyMessage = "لا يوجد سائقون",
  getOptionLabel = getDriverName,
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const selected = useMemo(
    () => drivers.find((d) => String(d.id) === String(value)),
    [drivers, value]
  );

  const selectedLabel = selected ? getOptionLabel(selected) : "";

  useEffect(() => {
    if (selected) {
      setQuery(selectedLabel);
    } else if (!open) {
      setQuery("");
    }
  }, [selected, selectedLabel, open]);

  const filtered = useMemo(() => {
    if (selected && query === selectedLabel) return drivers;
    return drivers.filter((d) => matchesDriverSearch(d, query, getOptionLabel));
  }, [drivers, query, selected, selectedLabel, getOptionLabel]);

  const isSearching = query.trim().length > 0 && (!selected || query !== selectedLabel);
  const showAddButton = canAddDriver && isSearching && filtered.length === 0 && !loading;

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        if (selected) setQuery(selectedLabel);
        else setQuery("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [selected, selectedLabel]);

  const handleInputChange = (e) => {
    const next = e.target.value;
    setQuery(next);
    setOpen(true);
    if (selected && next !== selectedLabel) {
      onChange("");
    }
  };

  const handleSelect = (driver) => {
    onChange(String(driver.id));
    setQuery(getOptionLabel(driver));
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="flex gap-2 items-stretch">
      <div className="relative flex-1 min-w-0">
        <input
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={() => !disabled && setOpen(true)}
          disabled={disabled || loading}
          placeholder={loading ? "جاري تحميل السائقين..." : placeholder}
          className={modalInputClass}
          autoComplete="off"
        />
        <div className="absolute left-3 top-3 pointer-events-none text-gray-400">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
        {open && !disabled && !loading && (
          <ul className="absolute z-30 mt-1 w-full max-h-44 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg py-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-2.5 text-xs text-gray-400 text-right">
                {isSearching ? "لا توجد نتائج" : emptyMessage}
              </li>
            ) : (
              filtered.map((driver) => (
                <li key={driver.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelect(driver)}
                    className={`w-full px-3 py-2.5 text-sm text-right hover:bg-amber-50 transition-colors ${
                      String(driver.id) === String(value) ? "bg-amber-50 text-[#c9a84c] font-medium" : "text-gray-700"
                    }`}
                  >
                    <span className="block">{getOptionLabel(driver)}</span>
                    {getDriverPhone(driver) && (
                      <span className="block text-[11px] text-gray-400 mt-0.5" dir="ltr">
                        {getDriverPhone(driver)}
                      </span>
                    )}
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
      {showAddButton && (
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onAddDriver?.(query);
          }}
          className="shrink-0 px-3 py-2 rounded-xl border border-[#c9a84c] text-[#c9a84c] text-xs font-bold hover:bg-amber-50 transition-colors whitespace-nowrap"
        >
          + إضافة سائق
        </button>
      )}
    </div>
  );
}

function TripSenderFields({
  label = "اسم المرسل",
  useOtherSender,
  onEnableOtherSender,
  onRestoreTripSender,
  tripSenderName,
  hasTripDriver,
  customSenderName,
  onCustomSenderNameChange,
  accountNumber,
  onAccountNumberChange,
  tripDriverAccount,
  isSubmitting,
}) {
  const fromAccountValue = useOtherSender ? accountNumber : (tripDriverAccount || "");

  return (
    <>
      <ModalField label={label} required>
        {!useOtherSender ? (
          <div className="flex gap-2 items-stretch">
            <input
              type="text"
              value={tripSenderName || "—"}
              readOnly
              className={`${readOnlyInputClass} flex-1`}
              placeholder="لا يوجد سائق مسند للرحلة"
            />
            <button
              type="button"
              onClick={onEnableOtherSender}
              disabled={isSubmitting}
              className="shrink-0 px-3 py-2 rounded-xl border border-[#c9a84c] text-[#c9a84c] text-xs font-bold hover:bg-amber-50 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              مرسل آخر
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex gap-2 items-center justify-between">
              <button
                type="button"
                onClick={onRestoreTripSender}
                disabled={isSubmitting || !hasTripDriver}
                className="text-[11px] text-[#c9a84c] font-semibold hover:underline disabled:opacity-40"
              >
                الرجوع لسائق الرحلة
              </button>
              <span className="text-[11px] text-gray-400">مرسل آخر</span>
            </div>
            <input
              type="text"
              value={customSenderName}
              onChange={(e) => onCustomSenderNameChange(e.target.value)}
              placeholder="اكتب اسم المرسل..."
              className={modalInputClass}
              disabled={isSubmitting}
            />
          </div>
        )}
      </ModalField>

      <ModalField label="الآيبان" hint="من حساب المرسل (from account)" required={useOtherSender}>
        <input
          type="text"
          value={fromAccountValue}
          onChange={(e) => onAccountNumberChange(e.target.value)}
          readOnly={!useOtherSender}
          className={useOtherSender ? modalInputClass : readOnlyInputClass}
          placeholder={useOtherSender ? "آيبان المرسل" : "—"}
          disabled={isSubmitting}
          dir="ltr"
        />
      </ModalField>
    </>
  );
}

function DateField({ value, onChange, disabled }) {
  const inputRef = useRef(null);

  const openPicker = (e) => {
    if (disabled) return;
    const el = inputRef.current;
    if (!el) return;
    try {
      el.showPicker?.();
    } catch {
      /* fallback: native date input still works on focus */
    }
    if (e?.target !== el) el.focus();
  };

  return (
    <div className="relative" onClick={openPicker}>
      <input
        ref={inputRef}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={`${modalInputClass} cursor-pointer`}
      />
    </div>
  );
}

/**
 * AddPaymentModal — إضافة دفعة لرحلة من سجل الرحلات
 *
 * التدفق:
 * 1. السعر الكلي (من الرحلة، قابل للتعديل) + المبلغ المدفوع
 * 2. نوع المستلم: حسابنا | غير
 * 3. لو حسابنا → طريقة الدفع: تحويل بنكي | كاش | بوابة دفع
 * 4. تحويل بنكي → تاريخ + اسم المرسل (بحث سائق) + بنك مستلم + ملاحظات
 */
export default function AddPaymentModal({ isOpen, onClose, tripId, tripTotalPrice, onSuccess }) {
  const { can } = usePermissions();
  const canAddDriver = can(PERMISSIONS.DRIVERS_CREATE);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState(createEmptyForm);
  const [drivers, setDrivers] = useState([]);
  const [banks, setBanks] = useState([]);
  const [driversLoading, setDriversLoading] = useState(false);
  const [banksLoading, setBanksLoading] = useState(false);
  const [showAddDriver, setShowAddDriver] = useState(false);
  const [addDriverPhone, setAddDriverPhone] = useState("");
  const [useOtherSender, setUseOtherSender] = useState(false);
  const [assignedDriver, setAssignedDriver] = useState(null);
  const [brokerWithdrawRows, setBrokerWithdrawRows] = useState([]);
  const [refundEditRows, setRefundEditRows] = useState([]);
  const [commissionPaidSoFar, setCommissionPaidSoFar] = useState(0);
  const pendingDriverSelectRef = useRef(null);
  const wasOpenRef = useRef(false);

  const isOurAccount = formData.recipient_type === "حسابنا";
  const isBalanceRecipient = formData.recipient_type === "رصيد";
  const isBankTransfer = isOurAccount && formData.transfer_method === "تحويل بنكي";
  const isCash = isOurAccount && formData.transfer_method === "كاش";
  const isPaymentGateway = isOurAccount && formData.transfer_method === "بوابة دفع";

  const remainingAfterThisPayment = useMemo(
    () =>
      commissionRemaining(
        formData.our_commission,
        commissionPaidSoFar,
        formData.amount_paid,
      ),
    [formData.our_commission, commissionPaidSoFar, formData.amount_paid],
  );
  const fullyPaid =
    formData.amount_paid !== ""
    && remainingAfterThisPayment <= 0;
  const showNextPaymentFields =
    !formData.is_settlement
    && !fullyPaid
    && remainingAfterThisPayment > 0
    && Number(formData.next_payment_amount || remainingAfterThisPayment) > 0;
  const showSettlement = !fullyPaid;

  const loadDrivers = useCallback(async (signal) => {
    setDriversLoading(true);
    try {
      const list = await fetchAllDrivers(signal);
      setDrivers(list);
    } catch {
      setDrivers([]);
    } finally {
      setDriversLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const ctrl = new AbortController();
    loadDrivers(ctrl.signal);
    setBanksLoading(true);
    fetchBanks(ctrl.signal)
      .then(setBanks)
      .catch(() => setBanks([]))
      .finally(() => setBanksLoading(false));

    if (tripId) {
      fetchTripDetailsById(tripId)
        .then(({ trip }) => {
          const price = trip?.total_price ?? trip?.price ?? tripTotalPrice;
          const driver = trip?.driver ?? null;
          const driverId = driver?.id ?? trip?.driver_id ?? null;
          if (driver || driverId) {
            setAssignedDriver(driver ?? { id: driverId });
          } else {
            setAssignedDriver(null);
          }
          setFormData((p) => ({
            ...p,
            total_price: p.total_price || (price != null && price !== "" ? String(price) : ""),
            our_commission:
              p.our_commission
              || String(trip?.our_commission ?? trip?.commission_amount ?? ""),
            sender_driver_id:
              p.sender_driver_id || (driverId != null ? String(driverId) : ""),
          }));
          setCommissionPaidSoFar(
            Number(trip?.amount_paid ?? trip?.paid_amount ?? 0) || 0,
          );
        })
        .catch(() => {
          setAssignedDriver(null);
          setCommissionPaidSoFar(0);
        });
    } else {
      setAssignedDriver(null);
    }

    return () => ctrl.abort();
  }, [isOpen, tripId, loadDrivers, tripTotalPrice]);

  useEffect(() => {
    if (!isOpen) return;
    const ctrl = new AbortController();
    fetchUnpaidApprovedPaymentRequests(ctrl.signal)
      .then(({ brokerWithdrawals, refunds }) => {
        setBrokerWithdrawRows(brokerWithdrawals);
        setRefundEditRows(refunds);
      })
      .catch(() => {
        setBrokerWithdrawRows([]);
        setRefundEditRows([]);
      });
    return () => ctrl.abort();
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const seed =
        tripTotalPrice != null && tripTotalPrice !== ""
          ? String(tripTotalPrice)
          : "";
      setFormData(createEmptyForm(seed));
      setUseOtherSender(false);
      setAssignedDriver(null);
      setCommissionPaidSoFar(0);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, tripId, tripTotalPrice]);

  const resolvedAssignedDriver = useMemo(() => {
    if (!assignedDriver) return null;
    return drivers.find((d) => String(d.id) === String(assignedDriver.id)) || assignedDriver;
  }, [assignedDriver, drivers]);

  const tripSenderName = resolvedAssignedDriver ? getDriverName(resolvedAssignedDriver) : "";

  const driverWalletDebtor = useMemo(
    () => isWalletBalanceDebtor(formData.driver_balance),
    [formData.driver_balance],
  );

  useEffect(() => {
    if (!isOpen || !resolvedAssignedDriver) return;
    let cancelled = false;
    const driverId = resolvedAssignedDriver.id;

    const applyBalance = (driver) => {
      if (cancelled || !driver) return;
      const banking = getDriverBankingData(driver);
      setFormData((current) => ({
        ...current,
        driver_balance: String(banking.balance),
        driver_banking_status: banking.bankingStatus,
      }));
    };

    applyBalance(resolvedAssignedDriver);

    fetchDriverById(driverId)
      .then((fresh) => {
        if (cancelled || !fresh) return;
        const merged = mergeDriverFinancialFields(resolvedAssignedDriver, fresh);
        setDrivers((prev) =>
          prev.map((d) =>
            String(d.id) === String(driverId) ? mergeDriverFinancialFields(d, fresh) : d,
          ),
        );
        applyBalance(merged);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isOpen, resolvedAssignedDriver?.id]);

  const selectedRecipient = useMemo(() => {
    const pool =
      formData.recipient_mode === "بعمولة"
        ? listApprovedBrokerRecipients(brokerWithdrawRows)
        : formData.recipient_mode === "استرداد"
          ? listApprovedRefundRecipients(refundEditRows)
          : drivers;
    return pool.find((d) => String(d.id) === String(formData.recipient_driver_id));
  }, [
    drivers,
    brokerWithdrawRows,
    refundEditRows,
    tripId,
    formData.recipient_driver_id,
    formData.recipient_mode,
  ]);

  const recipientSearchList = useMemo(() => {
    if (formData.recipient_mode === "بعمولة") {
      return listApprovedBrokerRecipients(brokerWithdrawRows);
    }
    if (formData.recipient_mode === "استرداد") {
      return listApprovedRefundRecipients(refundEditRows);
    }
    return drivers;
  }, [formData.recipient_mode, brokerWithdrawRows, refundEditRows, tripId, drivers]);

  const isOtherRecipient = formData.recipient_type === "غير";

  const selectedBank = useMemo(
    () => banks.find((b) => String(b.id) === String(formData.bank_id)),
    [banks, formData.bank_id],
  );

  useEffect(() => {
    if (!isOpen || !isBankTransfer || banksLoading) return;
    const activeBanks = getActiveBanks(banks);
    if (!activeBanks.length) return;
    setFormData((current) => {
      if (current.bank_id && activeBanks.some((b) => String(b.id) === String(current.bank_id))) {
        return current;
      }
      return { ...current, ...applyBankSelection(activeBanks[0]) };
    });
  }, [isOpen, isBankTransfer, banks, banksLoading]);

  // املأ سائق الرحلة تلقائياً — إن لم يُفعَّل «مرسل آخر»
  useEffect(() => {
    if (!isOpen || useOtherSender || !resolvedAssignedDriver?.id) return;
    const type = formData.recipient_type;
    const method = formData.transfer_method;
    const needsTripSender =
      type === "رصيد" ||
      type === "غير" ||
      (type === "حسابنا" &&
        (method === "تحويل بنكي" || method === "بوابة دفع" || method === "كاش"));
    if (!needsTripSender) return;
    const id = String(resolvedAssignedDriver.id);
    setFormData((p) => ({
      ...p,
      sender_driver_id: id,
      custom_sender_name: "",
    }));
  }, [
    isOpen,
    useOtherSender,
    resolvedAssignedDriver?.id,
    formData.recipient_type,
    formData.transfer_method,
  ]);

  const set = (key, val) => setFormData((p) => ({ ...p, [key]: val }));

  /** مرسل آخر: النص في الحقل = sender_name للـ API وليس driver_id */
  const handleCustomSenderNameChange = (value) => {
    setFormData((p) => ({
      ...p,
      custom_sender_name: value,
      sender_driver_id: "",
    }));
  };

  const openAddDriver = (onSelect, phoneQuery = "") => {
    pendingDriverSelectRef.current = onSelect;
    setAddDriverPhone(String(phoneQuery ?? "").trim());
    setShowAddDriver(true);
  };

  const handleDriverCreated = async (created) => {
    const createdId =
      created?.id != null ? String(created.id) : created != null ? String(created) : null;
    const selectFn = pendingDriverSelectRef.current;
    try {
      const list = await fetchAllDrivers();
      setDrivers(list);
      const pickId =
        createdId && list.some((d) => String(d.id) === createdId)
          ? createdId
          : createdId ?? null;
      if (pickId && selectFn) selectFn(pickId);
    } catch {
      if (createdId && selectFn) selectFn(createdId);
    } finally {
      pendingDriverSelectRef.current = null;
      setAddDriverPhone("");
      setShowAddDriver(false);
    }
  };

  const resetMethodFields = (extra = {}) => ({
    sender_driver_id: "",
    driver_id: "",
    recipient_driver_id: "",
    trip_edit_request_id: "",
    recipient_mode: "",
    cash_recipient_name: "",
    custom_sender_name: "",
    account_number: "",
    recipient_account: "",
    bank_id: "",
    bank_name: "",
    commission_transfer_date: "",
    transfer_image: null,
    ...extra,
  });

  const handleRecipientTypeChange = (type) => {
    setUseOtherSender(false);
    setFormData((p) => ({
      ...p,
      recipient_type: type,
      transfer_method: "",
      transfer_image: type === "رصيد" ? null : p.transfer_image,
      ...resetMethodFields(),
    }));
  };

  const handleTransferMethodChange = (method) => {
    setUseOtherSender(false);
    const tripIdStr = resolvedAssignedDriver?.id != null ? String(resolvedAssignedDriver.id) : "";
    const usesTripSender =
      method === "تحويل بنكي" || method === "بوابة دفع" || method === "كاش";
    setFormData((p) => ({
      ...p,
      transfer_method: method,
      ...resetMethodFields({
        sender_driver_id: usesTripSender ? tripIdStr : "",
        account_number:
          usesTripSender && resolvedAssignedDriver
            ? getDriverBankAccount(resolvedAssignedDriver)
            : "",
      }),
    }));
  };

  const enableOtherSender = () => {
    setUseOtherSender(true);
    setFormData((p) => ({
      ...p,
      sender_driver_id: "",
      custom_sender_name: "",
      account_number: "",
    }));
  };

  const restoreTripSender = () => {
    setUseOtherSender(false);
    if (resolvedAssignedDriver?.id) {
      const id = String(resolvedAssignedDriver.id);
      setFormData((p) => ({
        ...p,
        sender_driver_id: id,
        custom_sender_name: "",
        account_number: getDriverBankAccount(resolvedAssignedDriver) || "",
      }));
    }
  };

  const handleRecipientModeChange = (mode) => {
    setFormData((p) => ({
      ...p,
      recipient_mode: mode,
      recipient_driver_id: "",
      trip_edit_request_id: "",
    }));
  };

  const handleClose = useCallback(() => {
    setFormData(createEmptyForm());
    setUseOtherSender(false);
    setAssignedDriver(null);
    pendingDriverSelectRef.current = null;
    setShowAddDriver(false);
    onClose();
  }, [onClose]);

  const tripDriverAccount = resolvedAssignedDriver
    ? getDriverBankAccount(resolvedAssignedDriver)
    : "";

  const senderFieldsProps = {
    useOtherSender,
    onEnableOtherSender: enableOtherSender,
    onRestoreTripSender: restoreTripSender,
    tripSenderName,
    hasTripDriver: Boolean(resolvedAssignedDriver?.id),
    customSenderName: formData.custom_sender_name,
    onCustomSenderNameChange: handleCustomSenderNameChange,
    accountNumber: formData.account_number,
    onAccountNumberChange: (v) => set("account_number", v),
    tripDriverAccount,
    isSubmitting,
  };

  const resolveSenderName = () => {
    if (isBankTransfer || isPaymentGateway || isCash || isOtherRecipient || isBalanceRecipient) {
      if (useOtherSender) {
        return formData.custom_sender_name.trim();
      }
      return tripSenderName;
    }
    return "";
  };

  const validateTripOrOtherSender = (label = "المرسل") => {
    if (useOtherSender) {
      if (!formData.custom_sender_name.trim()) {
        toast.error(`اكتب اسم ${label}`);
        return false;
      }
      if (!formData.account_number?.trim()) {
        toast.error("أدخل آيبان المرسل");
        return false;
      }
      return true;
    }
    if (!resolvedAssignedDriver && !formData.sender_driver_id) {
      toast.error("لا يوجد سائق مسند للرحلة");
      return false;
    }
    if (!tripDriverAccount && !formData.account_number?.trim()) {
      toast.error("لا يوجد آيبان مسجّل لسائق الرحلة");
      return false;
    }
    return true;
  };

  const handleRecipientDriverChange = (requestId) => {
    setFormData((p) => ({
      ...p,
      recipient_driver_id: requestId,
      trip_edit_request_id: requestId,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!tripId) {
      toast.error("معرّف الرحلة غير متوفر");
      return;
    }
    if (!formData.amount_paid || isSubmitting) return;

    const commissionCap = Number(formData.our_commission) || 0;
    const paidNum = Number(formData.amount_paid) || 0;
    const totalPaidAfter = commissionPaidSoFar + paidNum;
    if (commissionCap > 0 && totalPaidAfter > commissionCap + 0.009) {
      toast.error(
        `مجموع المدفوع (${formatPaymentMoney(totalPaidAfter)} ر.س) يتجاوز عمولتنا (${formatPaymentMoney(commissionCap)} ر.س)`,
      );
      return;
    }

    if (!formData.recipient_type) {
      toast.error("اختر نوع المستلم");
      return;
    }

    if (isBalanceRecipient) {
      if (!validateTripOrOtherSender("المرسل")) return;
    }

    if (isOurAccount && !formData.transfer_method) {
      toast.error("اختر طريقة الدفع");
      return;
    }

    if (isBankTransfer) {
      if (!formData.commission_transfer_date) {
        toast.error("اختر تاريخ التحويل");
        return;
      }
      if (!validateTripOrOtherSender()) return;
      if (!formData.bank_id) {
        toast.error("اختر اسم البنك المستلم");
        return;
      }
    }

    if (isPaymentGateway) {
      if (!formData.commission_transfer_date) {
        toast.error("اختر تاريخ التحويل");
        return;
      }
      if (!validateTripOrOtherSender()) return;
    }

    if (isCash) {
      if (!formData.commission_transfer_date) {
        toast.error("اختر تاريخ الاستلام");
        return;
      }
      if (!validateTripOrOtherSender("السائق")) return;
      if (!formData.cash_recipient_name.trim()) {
        toast.error("أدخل اسم المستلم");
        return;
      }
    }

    if (isOtherRecipient) {
      if (!validateTripOrOtherSender("المرسل")) return;
      if (!formData.recipient_mode) {
        toast.error("اختر استرداد أو عمولة وسيط");
        return;
      }
      const requestId = formData.trip_edit_request_id || formData.recipient_driver_id;
      if (formData.recipient_mode === "بعمولة" || formData.recipient_mode === "استرداد") {
        if (!requestId) {
          toast.error(
            formData.recipient_mode === "بعمولة"
              ? "اختر وسيطاً (الاسم والمبلغ)"
              : "اختر طلب استرداد (الاسم والمبلغ)",
          );
          return;
        }
      } else if (!formData.recipient_driver_id) {
        toast.error("اختر اسم المستلم");
        return;
      }
    }

    let senderAccount = useOtherSender
      ? (formData.account_number?.trim() || "")
      : (tripDriverAccount || "");
    const recipientAccount = isCash
      ? formData.cash_recipient_name.trim()
      : isOtherRecipient
        ? (selectedRecipient ? getDriverName(selectedRecipient) : "")
        : formData.recipient_account?.trim() || formData.bank_name || "";

    const payload = {
      ...formData,
      new_commission: formData.our_commission,
      our_commission: formData.our_commission,
      account_number: senderAccount,
      from_account: senderAccount,
      recipient_account: recipientAccount,
      to_account: isCash || isBankTransfer ? recipientAccount : undefined,
      bank_id: formData.bank_id || undefined,
      receiver_account_number: isBankTransfer ? recipientAccount || undefined : undefined,
      sender_name: resolveSenderName() || undefined,
      recipient_name: isOtherRecipient
        ? (selectedRecipient ? getDriverName(selectedRecipient) : undefined)
        : formData.cash_recipient_name || undefined,
      next_payment_date: formData.is_settlement || !showNextPaymentFields ? "" : formData.next_payment_date,
      next_payment_amount: formData.is_settlement || !showNextPaymentFields ? "" : formData.next_payment_amount,
      is_settlement: showSettlement && Boolean(formData.is_settlement),
    };

    if (isOurAccount) {
      payload.driver_id = undefined;
      payload.sender_driver_id = undefined;
      payload.recipient_driver_id = undefined;
      payload.recipient_mode = undefined;
      payload.sender_name = resolveSenderName() || undefined;
      if (isCash) {
        payload.receiver_name = formData.cash_recipient_name.trim() || undefined;
        payload.cash_recipient_name = formData.cash_recipient_name.trim() || undefined;
      }
    } else if (isBalanceRecipient) {
      const assignDriverId =
        resolvedAssignedDriver?.id != null ? String(resolvedAssignedDriver.id) : "";
      const driverWalletAccount = resolvedAssignedDriver
        ? getDriverBankAccount(resolvedAssignedDriver)
        : "";
      payload.sender_name = resolveSenderName() || undefined;
      payload.driver_id = assignDriverId || undefined;
      payload.to_account = driverWalletAccount || undefined;
      payload.recipient_account = driverWalletAccount || undefined;
      payload.wallet_balance = formData.driver_balance;
      payload.banking_status = formData.driver_banking_status;
      payload.driver_banking_status = formData.driver_banking_status;
      payload.sender_driver_id = undefined;
      payload.recipient_driver_id = undefined;
      payload.recipient_mode = undefined;
      payload.commission_transfer_date = undefined;
      payload.transfer_image = undefined;
    } else if (isOtherRecipient) {
      payload.payment_type =
        formData.recipient_mode === "بعمولة"
          ? "broker_commission"
          : formData.recipient_mode === "استرداد"
            ? "refund"
            : undefined;
      payload.trip_edit_request_id =
        formData.trip_edit_request_id || formData.recipient_driver_id || undefined;
      payload.sender_name = resolveSenderName() || undefined;
      payload.driver_id = undefined;
      payload.sender_driver_id = undefined;
      payload.recipient_driver_id = undefined;
      payload.recipient_mode = undefined;
      payload.commission_transfer_date = undefined;
    }

    setIsSubmitting(true);
    const balanceDriverId =
      isBalanceRecipient && resolvedAssignedDriver?.id != null
        ? String(resolvedAssignedDriver.id)
        : null;
    try {
      const actor = await fetchApiActorContext();
      if (!actor.sales_id) {
        toast.error("لا يمكن تحديد الموظف — سجّل الدخول مرة أخرى");
        return;
      }
      const json = await addTripPayment(tripId, {
        ...payload,
        sales_id: actor.sales_id,
        sale_id: actor.sales_id,
        account_id: actor.account_id ?? undefined,
      });

      if (balanceDriverId) {
        let balanceToStore = extractWalletBalanceFromResponse(json);
        let bankingStatus = bankingStatusFromBalance(formData.driver_balance);
        if (balanceToStore == null) {
          try {
            const list = await fetchAllDrivers();
            const fresh = list.find((d) => String(d.id) === balanceDriverId);
            if (fresh) {
              const banking = getDriverBankingData(fresh);
              balanceToStore = banking.balance;
              bankingStatus = banking.bankingStatus;
            }
          } catch {
            /* ignore */
          }
        }
        if (balanceToStore == null) {
          balanceToStore = parseWalletBalance(formData.driver_balance);
        }
        if (Number.isFinite(balanceToStore)) {
          saveDriverBankingData(balanceDriverId, {
            balance: balanceToStore,
            bankingStatus,
          });
        }
        window.dispatchEvent(new CustomEvent("drivers-list-refresh"));
      }

      toast.success(json.message || "تمت إضافة الدفعة بنجاح");
      onSuccess?.(json, {
        amount_paid: formData.amount_paid,
        total_price: formData.total_price,
        transfer_method: formData.transfer_method,
        account_number: senderAccount,
        sender_name: resolveSenderName(),
        recipient_type: formData.recipient_type,
        sender_driver_id: formData.sender_driver_id,
        driver_id: formData.driver_id,
        driver_name: resolveSenderName() || tripSenderName || "",
        recipient_name: isOtherRecipient
          ? (selectedRecipient ? getDriverName(selectedRecipient) : "")
          : formData.cash_recipient_name,
        recipient_driver_id: formData.recipient_driver_id,
        recipient_account: recipientAccount,
        bank_name: formData.bank_name,
        commission_transfer_date: formData.commission_transfer_date,
        recipient_mode: formData.recipient_mode,
        transfer_image: formData.transfer_image,
        payment_note: formData.payment_note,
        next_payment_date: formData.next_payment_date,
        next_payment_amount: formData.next_payment_amount,
        is_settlement: formData.is_settlement,
      });
      setFormData(createEmptyForm());
      setUseOtherSender(false);
      setAssignedDriver(null);
      onClose();
    } catch (err) {
      toast.error(err.message || "حدث خطأ");
    } finally {
      setIsSubmitting(false);
    }
  };

  const driverSelectProps = {
    drivers,
    loading: driversLoading,
    disabled: isSubmitting,
    canAddDriver,
  };

  return (
    <>
      <AppModal
        isOpen={isOpen}
        onClose={handleClose}
        title="إضافة دفعة جديدة"
        isSubmitting={isSubmitting}
        size="md"
      >
        <form method="post" action="#" onSubmit={handleSubmit} className="space-y-4" noValidate>
          <ModalField label="السعر الكلي للرحلة">
            <input
              type="number"
              placeholder="السعر الكلي"
              value={formData.total_price}
              onChange={(e) => set("total_price", e.target.value)}
              className={modalInputClass}
              disabled={isSubmitting}
            />
          </ModalField>

          <ModalField
            label="عمولتنا"
            hint={formData.our_commission ? "الحد الأقصى للمدفوع من العمولة" : "يُحمّل من الرحلة عند الإرسال"}
          >
            <input
              type="number"
              placeholder="عمولة الرحلة"
              value={formData.our_commission}
              onChange={(e) => {
                const commission = e.target.value;
                setFormData((p) => {
                  const cap = Number(commission) || 0;
                  const remaining = commissionRemaining(
                    cap,
                    commissionPaidSoFar,
                    p.amount_paid,
                  );
                  return {
                    ...p,
                    our_commission: commission,
                    next_payment_amount:
                      p.amount_paid !== "" && cap > 0 ? String(remaining) : p.next_payment_amount,
                  };
                });
              }}
              className={modalInputClass}
              disabled={isSubmitting}
            />
          </ModalField>

          {(Number(formData.our_commission) > 0 || commissionPaidSoFar > 0) && (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-3 py-2.5 text-right">
                <p className="text-[10px] font-medium text-emerald-800/90">مدفوع سابقاً (من العمولة)</p>
                <p className="text-sm font-bold text-emerald-900 tabular-nums mt-0.5" dir="ltr">
                  {formatPaymentMoney(commissionPaidSoFar)}
                  <span className="text-[10px] font-semibold text-emerald-800/80 mr-1">ر.س</span>
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-100 px-3 py-2.5 text-right">
                <p className="text-[10px] font-medium text-amber-900/90">المتبقي من العمولة</p>
                <p className="text-sm font-bold text-amber-950 tabular-nums mt-0.5" dir="ltr">
                  {formatPaymentMoney(
                    commissionRemaining(
                      formData.our_commission,
                      commissionPaidSoFar,
                      formData.amount_paid,
                    ),
                  )}
                  <span className="text-[10px] font-semibold text-amber-900/80 mr-1">ر.س</span>
                </p>
              </div>
            </div>
          )}

          <ModalField
            label="المبلغ المدفوع"
            required
            hint="دفعة هذه المرة من العمولة — وليس من السعر الكلي"
          >
            <input
              type="number"
              required
              placeholder="مبلغ الدفعة الحالية"
              value={formData.amount_paid}
              onChange={(e) => {
                const paid = e.target.value;
                const commission = Number(formData.our_commission) || 0;
                const remaining = commissionRemaining(
                  commission,
                  commissionPaidSoFar,
                  paid,
                );
                setFormData((p) => ({
                  ...p,
                  amount_paid: paid,
                  next_payment_amount:
                    paid !== "" && commission > 0 ? String(remaining) : p.next_payment_amount,
                }));
              }}
              className={modalInputClass}
              disabled={isSubmitting}
            />
          </ModalField>

          {resolvedAssignedDriver && (
            <ModalField label="رصيد السائق الحالي" hint="للعرض فقط — لا يُعدَّل من هنا">
              <div className="flex items-center gap-2">
                <div
                  className={`${readOnlyInputClass} flex-1 min-h-[2.75rem] flex items-center justify-end px-3 tabular-nums select-none pointer-events-none`}
                  dir="ltr"
                >
                  {formData.driver_balance !== "" ? formData.driver_balance : "0"}
                </div>
                <span className={`shrink-0 rounded-lg px-3 py-2 text-xs font-bold ${
                  driverWalletDebtor
                    ? "bg-red-50 text-red-600"
                    : "bg-green-50 text-green-600"
                }`}>
                  {driverWalletDebtor ? "غير مؤهل" : "مؤهل"}
                </span>
              </div>
            </ModalField>
          )}

          <ModalField label="نوع المستلم" required>
            <select
              value={formData.recipient_type}
              onChange={(e) => handleRecipientTypeChange(e.target.value)}
              className={modalInputClass}
              disabled={isSubmitting}
              required
            >
              <option value="" disabled hidden>اختر</option>
              <option value="حسابنا">حسابنا</option>
              <option value="رصيد">رصيد</option>
              <option value="غير">غير</option>
            </select>
          </ModalField>

          {isBalanceRecipient && (
            <div className="space-y-4">
              <TripSenderFields label="اسم المرسل" {...senderFieldsProps} />
            </div>
          )}

          {isOurAccount && (
            <ModalField label="طريقة الدفع" required>
              <select
                value={formData.transfer_method}
                onChange={(e) => handleTransferMethodChange(e.target.value)}
                className={modalInputClass}
                disabled={isSubmitting}
                required
              >
                <option value="" disabled hidden>اختر</option>
                <option value="تحويل بنكي">تحويل بنكي</option>
                <option value="كاش">كاش</option>
                <option value="بوابة دفع">بوابة دفع</option>
              </select>
            </ModalField>
          )}

          {(isBankTransfer || isPaymentGateway) && (
            <div className="space-y-4">
              <ModalField label="تاريخ التحويل" required>
                <DateField
                  value={formData.commission_transfer_date}
                  onChange={(v) => set("commission_transfer_date", v)}
                  disabled={isSubmitting}
                />
              </ModalField>

              <TripSenderFields label="اسم المرسل" {...senderFieldsProps} />

              {isBankTransfer && (
                <ModalField label="بيانات البنك المستلم" required>
                  <BankReadOnlyFields
                    bank={selectedBank}
                    banks={getActiveBanks(banks)}
                    loading={banksLoading}
                    inputClass={modalInputClass}
                    readOnlyInputClass={readOnlyInputClass}
                    disabled={isSubmitting}
                    onBankChange={(next) => {
                      setFormData((prev) => ({ ...prev, ...applyBankSelection(next) }));
                    }}
                  />
                </ModalField>
              )}

              <ModalField label="صورة التحويل">
                <label className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-500 hover:bg-gray-50 transition-colors ${isSubmitting ? "opacity-50 pointer-events-none" : ""}`}>
                  <Upload className="w-4 h-4 text-gray-400" />
                  <span>{formData.transfer_image ? formData.transfer_image.name : "اختر الملف"}</span>
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    disabled={isSubmitting}
                    onChange={(e) => set("transfer_image", e.target.files?.[0] ?? null)}
                  />
                </label>
              </ModalField>
            </div>
          )}

          {isCash && (
            <div className="space-y-4">
              <ModalField label="تاريخ الاستلام" required>
                <DateField
                  value={formData.commission_transfer_date}
                  onChange={(v) => set("commission_transfer_date", v)}
                  disabled={isSubmitting}
                />
              </ModalField>

              <TripSenderFields label="اسم السائق" {...senderFieldsProps} />

              <ModalField label="اسم المستلم" required>
                <input
                  type="text"
                  value={formData.cash_recipient_name}
                  onChange={(e) => set("cash_recipient_name", e.target.value)}
                  placeholder="ادخل اسم المستلم"
                  className={modalInputClass}
                  disabled={isSubmitting}
                  required
                />
              </ModalField>

              <ModalField label="صورة التحويل">
                <label className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-500 hover:bg-gray-50 transition-colors ${isSubmitting ? "opacity-50 pointer-events-none" : ""}`}>
                  <Upload className="w-4 h-4 text-gray-400" />
                  <span>{formData.transfer_image ? formData.transfer_image.name : "اختر الملف"}</span>
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    disabled={isSubmitting}
                    onChange={(e) => set("transfer_image", e.target.files?.[0] ?? null)}
                  />
                </label>
              </ModalField>
            </div>
          )}

          {isOtherRecipient && (
            <div className="space-y-4">
              <TripSenderFields label="اسم المرسل" {...senderFieldsProps} />

              <ModalField label="اسم المستلم" required>
                <div className="flex gap-2 mb-2">
                  {[
                    { value: "استرداد", label: "استرداد" },
                    { value: "بعمولة", label: "عمولة وسيط" },
                  ].map(({ value, label }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => handleRecipientModeChange(value)}
                      disabled={isSubmitting}
                      className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-colors disabled:opacity-50 ${
                        formData.recipient_mode === value
                          ? "bg-[#c9a84c] text-white shadow-sm"
                          : "border border-gray-200 text-gray-600 hover:bg-gray-50"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {formData.recipient_mode ? (
                  <>
                    <DriverSearchSelect
                      drivers={recipientSearchList}
                      loading={
                        formData.recipient_mode === "بعمولة" || formData.recipient_mode === "استرداد"
                          ? false
                          : driversLoading
                      }
                      disabled={isSubmitting}
                      canAddDriver={false}
                      value={formData.recipient_driver_id}
                      onChange={handleRecipientDriverChange}
                      emptyMessage={
                        formData.recipient_mode === "استرداد"
                          ? "لا يوجد استرداد (سائق آخر) معتمد وغير مدفوع"
                          : formData.recipient_mode === "بعمولة"
                            ? "لا يوجد وسيط بسحب معتمد وغير مدفوع"
                            : "لا يوجد سائقون"
                      }
                      getOptionLabel={(item) => item.name || getDriverName(item)}
                      placeholder={
                        formData.recipient_mode === "بعمولة"
                          ? "اختر وسيطاً (الاسم والمبلغ)..."
                          : formData.recipient_mode === "استرداد"
                            ? "اختر طلب استرداد معتمد (الاسم والمبلغ)..."
                            : `ابحث عن مستلم (${formData.recipient_mode})...`
                      }
                    />
                    {formData.recipient_mode === "بعمولة" && !recipientSearchList.length && (
                      <p className="text-xs text-amber-700 text-right mt-1">
                        لا يوجد وسيط بسحب معتمد وغير مدفوع بعد الموافقة في مركز الموافقات.
                      </p>
                    )}
                    {formData.recipient_mode === "استرداد" && !recipientSearchList.length && (
                      <p className="text-xs text-amber-700 text-right mt-1">
                        لا يوجد استرداد بطريقة «سائق آخر» معتمد ولم يُسدَّد بعد.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-gray-400 text-right">اختر استرداد أو عمولة وسيط أولاً</p>
                )}
              </ModalField>

              <ModalField label="صورة التحويل">
                <label className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-500 hover:bg-gray-50 transition-colors ${isSubmitting ? "opacity-50 pointer-events-none" : ""}`}>
                  <Upload className="w-4 h-4 text-gray-400" />
                  <span>{formData.transfer_image ? formData.transfer_image.name : "اختر الملف"}</span>
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    disabled={isSubmitting}
                    onChange={(e) => set("transfer_image", e.target.files?.[0] ?? null)}
                  />
                </label>
              </ModalField>
            </div>
          )}

          <div className="space-y-3">
            {showNextPaymentFields && (
              <>
                <div className="flex items-end gap-3">
                  <label className="text-xs font-semibold text-gray-600 whitespace-nowrap pb-2.5 shrink-0">
                    الدفعة القادمة
                  </label>
                  <div className="flex-1 min-w-0">
                    <DateField
                      value={formData.next_payment_date}
                      onChange={(v) => set("next_payment_date", v)}
                      disabled={isSubmitting}
                    />
                  </div>
                </div>
                <ModalField label="مبلغ الدفعة القادمة">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="ادخل مبلغ الدفعة القادمة"
                    value={formData.next_payment_amount}
                    onChange={(e) => set("next_payment_amount", e.target.value)}
                    className={modalInputClass}
                    disabled={isSubmitting}
                    dir="ltr"
                  />
                </ModalField>
              </>
            )}
            {showSettlement && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setFormData((p) => {
                      const next = !p.is_settlement;
                      return {
                        ...p,
                        is_settlement: next,
                        ...(next
                          ? { next_payment_date: "", next_payment_amount: "" }
                          : {}),
                      };
                    });
                  }}
                  disabled={isSubmitting}
                  className={`w-full rounded-xl py-2.5 text-sm font-bold transition-all disabled:opacity-50 ${
                    formData.is_settlement
                      ? "bg-[#c9a84c] text-white shadow-sm"
                      : "border border-gray-200 text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  تسوية
                </button>
                {formData.is_settlement && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 text-right">
                    التسوية تغلق المتبقي على الرحلة — حتى لو الدفعة الحالية أقل من الباقي، مش هيبقى فيه دفعات لاحقة.
                  </p>
                )}
              </>
            )}
          </div>

          <ModalField label="ملاحظات" hint="اختياري">
            <textarea
              rows={2}
              placeholder="أضف ملاحظة (اختياري)"
              value={formData.payment_note}
              onChange={(e) => set("payment_note", e.target.value)}
              className={`${modalInputClass} resize-none`}
              disabled={isSubmitting}
            />
          </ModalField>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-xl bg-[#4a4746] py-3 text-sm font-semibold text-white hover:bg-[#383534] active:scale-[0.99] transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed mt-1"
          >
            {isSubmitting ? "جاري الحفظ..." : "حفظ"}
          </button>
        </form>
      </AppModal>

      <DriverFormModal
        isOpen={showAddDriver}
        onClose={() => {
          setShowAddDriver(false);
          setAddDriverPhone("");
          pendingDriverSelectRef.current = null;
        }}
        driverData={null}
        initialPhone={addDriverPhone}
        onSaved={handleDriverCreated}
        onToast={(type, message) => toast[type](message)}
        stackAbove
      />
    </>
  );
}
