import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Upload } from "lucide-react";
import { useToast } from "../lib/toast";
import AppModal, { ModalField, modalInputClass } from "./ui/AppModal";
import { fetchTripDetailsById, assignDriverV2, isAssignPendingApprovalResponse } from "../services/tripService.js";
import { getCurrentSale } from "../services/authService.js";
import { salesIdsOnTrip } from "../services/accountsService.js";
import { fetchAllDrivers } from "../services/driverSaleChatService.js";
import { fetchBanks, applyBankSelection, getActiveBanks } from "../services/bankService.js";
import BankReadOnlyFields from "./ui/BankReadOnlyFields.jsx";
import { fetchSalesList, resolveSalesRecordId } from "../services/salesService.js";
import DriverFormModal from "./drivers/DriverFormModal.jsx";
import { usePermissions } from "../hooks/usePermissions.js";
import { PERMISSIONS } from "../lib/permissions.js";
import { getDriverBankAccount } from "../lib/driverUtils.js";
import { getDriverBankingData, saveDriverBankingData, bankingStatusFromBalance, isWalletBalanceDebtor, parseWalletBalance, mergeDriverFinancialFields } from "../lib/driverBanking.js";
import { fetchDriverById } from "../lib/driverStatuses.js";
import {
  fetchUnpaidApprovedPaymentRequests,
  listApprovedBrokerRecipients,
  listApprovedRefundRecipients,
} from "../services/brokerService.js";
import { loadPlatformAccountsWithMembers } from "../services/platformAccountsService.js";
import { enrichUserWithAccount, groupUsersByAccount } from "../services/accountRegistryService.js";
import {
  resolveAssignmentActors,
  resolveCurrentSalesPk,
  resolveSalesUidForApi,
  fetchApiActorContext,
} from "../lib/assignmentContext.js";
import { phonesMatchSearch } from "../lib/phoneValidation.js";

const readOnlyInputClass = `${modalInputClass} bg-gray-50 text-gray-600 cursor-not-allowed`;

const EMPTY_FORM = {
  trip_id: "",
  driver_id: "",
  driver_balance: "",
  driver_banking_status: "",
  our_commission: "",
  total_price: "",
  paid_amount: "",
  recipient_type: "",
  transfer_method: "",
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
  next_payment_date: "",
  next_payment_amount: "",
  is_settlement: false,
  notes: "",
  transfer_image: null,
  sales_id: "",
};

function calcCommission15(priceVal) {
  const n = Number(priceVal);
  if (!Number.isFinite(n) || n < 0) return "";
  return String(Math.round(n * 0.15 * 100) / 100);
}

function commissionBalanceAfterPaid(commissionVal, paidVal) {
  const commission = Number(commissionVal) || 0;
  const paid = Number(paidVal) || 0;
  return Math.max(0, commission - paid);
}

function nextPaymentFromCommission(form, commissionVal) {
  if (form.paid_amount === "") return form.next_payment_amount;
  const commission = Number(commissionVal) || 0;
  if (commission <= 0) return form.next_payment_amount;
  return String(commissionBalanceAfterPaid(commission, form.paid_amount));
}

function getDriverName(driver) {
  return [driver?.name, driver?.last_name].filter(Boolean).join(" ").trim() || "—";
}

function getDriverPhone(driver) {
  return String(driver?.phone ?? "").trim();
}

function matchesDriverSearch(driver, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const name = getDriverName(driver).toLowerCase();
  const banking = getDriverBankingData(driver);
  return name.includes(q)
    || phonesMatchSearch(getDriverPhone(driver), q)
    || banking.bankingStatus.includes(q);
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
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const selected = useMemo(
    () => drivers.find((d) => String(d.id) === String(value)),
    [drivers, value]
  );
  const optionLabel = (driver) => driver?.name || getDriverName(driver);
  const selectedLabel = selected ? optionLabel(selected) : "";

  useEffect(() => {
    if (selected) setQuery(selectedLabel);
    else if (!open) setQuery("");
  }, [selected, selectedLabel, open]);

  const filtered = useMemo(() => {
    if (selected && query === selectedLabel) return drivers;
    return drivers.filter((d) => matchesDriverSearch(d, query));
  }, [drivers, query, selected, selectedLabel]);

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

  return (
    <div ref={containerRef} className="flex gap-2 items-stretch">
      <div className="relative flex-1 min-w-0">
        <input
          type="text"
          value={query}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            setOpen(true);
            if (selected && next !== selectedLabel) onChange("");
          }}
          onFocus={() => !disabled && setOpen(true)}
          disabled={disabled || loading}
          placeholder={loading ? "جاري تحميل السائقين..." : placeholder}
          className={modalInputClass}
          autoComplete="off"
        />
        {open && !disabled && !loading && (
          <ul className="absolute z-30 mt-1 w-full max-h-44 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg py-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-2.5 text-xs text-gray-400 text-right">
                {isSearching ? "لا توجد نتائج" : "لا يوجد سائقون"}
              </li>
            ) : (
              filtered.map((driver) => {
                const banking = getDriverBankingData(driver);
                return (
                <li key={driver.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onChange(String(driver.id));
                      setQuery(optionLabel(driver));
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 text-sm text-right hover:bg-amber-50 transition-colors ${
                      String(driver.id) === String(value) ? "bg-amber-50 text-[#c9a84c] font-medium" : "text-gray-700"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span>{optionLabel(driver)}</span>
                      <span className={`shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                        banking.isDebtor ? "bg-red-50 text-red-600" : "bg-green-50 text-green-600"
                      }`}>
                        {banking.bankingStatus}
                      </span>
                    </span>
                    <span className="flex items-center justify-between gap-2 text-[11px] text-gray-400 mt-0.5">
                      <span>{banking.balance.toLocaleString("ar-SA")} ر.س</span>
                      {getDriverPhone(driver) && <span dir="ltr">{getDriverPhone(driver)}</span>}
                    </span>
                  </button>
                </li>
                );
              })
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

function getSalesName(sale) {
  return String(sale?.name ?? sale?.fullName ?? "").trim() || "—";
}

function getSalesPhone(sale) {
  return String(sale?.phone ?? "").trim();
}

function formatSalesOption(sale) {
  const name = getSalesName(sale);
  const phone = getSalesPhone(sale);
  return phone ? `${name} — ${phone}` : name;
}

function matchesSalesSearch(sale, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const name = getSalesName(sale).toLowerCase();
  const email = String(sale?.email ?? "").toLowerCase();
  const phone = getSalesPhone(sale).replace(/\s/g, "");
  const qDigits = q.replace(/\s/g, "");
  return (
    name.includes(q) ||
    email.includes(q) ||
    (qDigits && phone.includes(qDigits))
  );
}

/** سيرش واختيار أكونت من قائمة الموظفين */
function AccountSearchSelect({ accounts, value, onChange, loading, disabled }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const selected = useMemo(
    () => accounts.find((a) => a.accountKey === value),
    [accounts, value]
  );
  const selectedLabel = selected ? (selected.accountName || selected.accountLabel || selected.accountKey) : "";

  useEffect(() => {
    if (selected) setQuery(selectedLabel);
    else if (!open) setQuery("");
  }, [selected, selectedLabel, open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || (selected && query === selectedLabel)) return accounts;
    return accounts.filter((a) => {
      const name = (a.accountName || a.accountLabel || "").toLowerCase();
      const phone = (a.accountPhoneDisplay || a.accountNumber || "").replace(/\D/g, "");
      const qDigits = q.replace(/\D/g, "");
      return name.includes(q) || (qDigits && phone.includes(qDigits));
    });
  }, [accounts, query, selected, selectedLabel]);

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

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={query}
        onChange={(e) => {
          const next = e.target.value;
          setQuery(next);
          setOpen(true);
          if (selected && next !== selectedLabel) onChange("");
        }}
        onFocus={() => !disabled && setOpen(true)}
        disabled={disabled || loading}
        placeholder={loading ? "جاري تحميل الأكونتات..." : "ابحث باسم الأكونت أو رقمه..."}
        className={modalInputClass}
        autoComplete="off"
      />
      <div className="absolute left-3 top-3 pointer-events-none text-gray-400">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </div>
      {open && !disabled && !loading && (
        <ul className="absolute z-50 mt-1 w-full max-h-56 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg py-1">
          {filtered.length === 0 ? (
            <li className="px-3 py-2.5 text-xs text-gray-400 text-right">لا توجد نتائج</li>
          ) : (
            filtered.map((account) => (
              <li key={account.accountKey}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(account.accountKey);
                    setQuery(account.accountName || account.accountLabel || account.accountKey);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2.5 text-sm text-right hover:bg-amber-50 transition-colors ${
                    account.accountKey === value ? "bg-amber-50 text-[#c9a84c] font-medium" : "text-gray-700"
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium">{account.accountName || account.accountLabel || "—"}</span>
                    <span className="text-[11px] text-gray-400">{account.memberCount ?? 0} موظف</span>
                  </span>
                  {account.accountPhoneDisplay && (
                    <span className="block text-[11px] text-gray-400 mt-0.5" dir="ltr">
                      {account.accountPhoneDisplay}
                    </span>
                  )}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/** سيرش واختيار موظف داخل أكونت محدد */
function SalesInAccountSelect({ members, value, onChange, disabled }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const selected = useMemo(
    () => members.find((m) => String(m.id) === String(value)),
    [members, value]
  );
  const selectedLabel = selected ? (selected.name || selected.fullName || "") : "";

  useEffect(() => {
    if (selected) setQuery(selectedLabel);
    else if (!open) setQuery("");
  }, [selected, selectedLabel, open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || (selected && query === selectedLabel)) return members;
    return members.filter((m) => {
      const name = (m.name || m.fullName || "").toLowerCase();
      const phone = String(m.phone ?? "").replace(/\D/g, "");
      const qDigits = q.replace(/\D/g, "");
      return name.includes(q) || (qDigits && phone.includes(qDigits));
    });
  }, [members, query, selected, selectedLabel]);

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

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={query}
        onChange={(e) => {
          const next = e.target.value;
          setQuery(next);
          setOpen(true);
          if (selected && next !== selectedLabel) onChange("");
        }}
        onFocus={() => !disabled && setOpen(true)}
        disabled={disabled || members.length === 0}
        placeholder={members.length === 0 ? "لا يوجد موظفين في هذا الأكونت" : "ابحث باسم الموظف أو رقمه..."}
        className={modalInputClass}
        autoComplete="off"
      />
      <div className="absolute left-3 top-3 pointer-events-none text-gray-400">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </div>
      {open && !disabled && (
        <ul className="absolute z-50 mt-1 w-full max-h-56 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg py-1">
          {filtered.length === 0 ? (
            <li className="px-3 py-2.5 text-xs text-gray-400 text-right">لا توجد نتائج</li>
          ) : (
            filtered.map((member) => (
              <li key={member.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(String(member.id));
                    setQuery(member.name || member.fullName || "");
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2.5 text-sm text-right hover:bg-amber-50 transition-colors ${
                    String(member.id) === String(value) ? "bg-amber-50 text-[#c9a84c] font-medium" : "text-gray-700"
                  }`}
                >
                  <span className="block font-medium">{member.name || member.fullName || "—"}</span>
                  {member.phone && (
                    <span className="block text-[11px] text-gray-400 mt-0.5" dir="ltr">{member.phone}</span>
                  )}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/** بحث واختيار مندوب من خدمة العملاء (/api/sales) */
function SalesSearchSelect({
  sales,
  value,
  onChange,
  loading,
  disabled,
  placeholder = "ابحث بالاسم أو الهاتف...",
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const selected = useMemo(
    () => sales.find((s) => String(s.id) === String(value)),
    [sales, value]
  );
  const selectedLabel = selected ? formatSalesOption(selected) : "";

  useEffect(() => {
    if (selected) setQuery(selectedLabel);
    else if (!open) setQuery("");
  }, [selected, selectedLabel, open]);

  const filtered = useMemo(() => {
    if (selected && query === selectedLabel) return sales;
    return sales.filter((s) => matchesSalesSearch(s, query));
  }, [sales, query, selected, selectedLabel]);

  const isSearching = query.trim().length > 0 && (!selected || query !== selectedLabel);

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

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={query}
        onChange={(e) => {
          const next = e.target.value;
          setQuery(next);
          setOpen(true);
          if (selected && next !== selectedLabel) onChange("");
        }}
        onFocus={() => !disabled && setOpen(true)}
        disabled={disabled || loading}
        placeholder={loading ? "جاري تحميل خدمة العملاء..." : placeholder}
        className={modalInputClass}
        autoComplete="off"
      />
      <div className="absolute left-3 top-3 pointer-events-none text-gray-400">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </div>
      {open && !disabled && !loading && (
        <ul className="absolute z-50 mt-1 w-full max-h-64 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg py-1">
          {filtered.length === 0 ? (
            <li className="px-3 py-2.5 text-xs text-gray-400 text-right">
              {isSearching ? "لا توجد نتائج" : "لا يوجد مندوبون"}
            </li>
          ) : (
            filtered.map((sale) => (
              <li key={sale.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(String(sale.id));
                    setQuery(formatSalesOption(sale));
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2.5 text-sm text-right hover:bg-amber-50 transition-colors ${
                    String(sale.id) === String(value) ? "bg-amber-50 text-[#c9a84c] font-medium" : "text-gray-700"
                  }`}
                >
                  <span className="block font-medium">{getSalesName(sale)}</span>
                  <span className="block text-[11px] text-gray-400 mt-0.5" dir="ltr">
                    {[getSalesPhone(sale), sale.email].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

function DateField({ value, onChange, disabled }) {
  const inputRef = useRef(null);
  const openPicker = () => {
    if (disabled) return;
    try {
      inputRef.current?.showPicker?.();
    } catch {
      /* ignore */
    }
    inputRef.current?.focus();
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
 * AssignTripModal — إسناد رحلة لسائق
 */
export default function AssignTripModal({
  isOpen,
  onClose,
  tripId: fixedTripId,
  driverId: fixedDriverId,
  driverName,
  tripTotalPrice,
  onSuccess,
  zIndex,
}) {
  const toast = useToast();
  const { can } = usePermissions();
  const canAddDriver = can(PERMISSIONS.DRIVERS_CREATE);

  const [loading, setLoading] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [drivers, setDrivers] = useState([]);
  const [driversLoading, setDriversLoading] = useState(false);
  const [banks, setBanks] = useState([]);
  const [banksLoading, setBanksLoading] = useState(false);
  const [salesList, setSalesList] = useState([]);
  const [platformAccountsGrouped, setPlatformAccountsGrouped] = useState([]);
  const [salesLoading, setSalesLoading] = useState(false);
  const [showOtherSales, setShowOtherSales] = useState(false);
  const [selectedAccountKey, setSelectedAccountKey] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [commissionManual, setCommissionManual] = useState(false);
  const [useOtherSender, setUseOtherSender] = useState(false);
  const [showAddDriver, setShowAddDriver] = useState(false);
  const [addDriverPhone, setAddDriverPhone] = useState("");
  const [brokerWithdrawRows, setBrokerWithdrawRows] = useState([]);
  const [refundEditRows, setRefundEditRows] = useState([]);
  const [tripSalesIds, setTripSalesIds] = useState([]);
  const pendingDriverSelectRef = useRef(null);

  const fromDriverPage = Boolean(fixedDriverId);
  const fromTripPage = Boolean(fixedTripId);

  const isOurAccount = form.recipient_type === "حسابنا";
  const isBalanceRecipient = form.recipient_type === "رصيد";
  const isOtherRecipient = form.recipient_type === "غير";
  const isBankTransfer = isOurAccount && form.transfer_method === "تحويل بنكي";
  const isCash = isOurAccount && form.transfer_method === "كاش";
  const isPaymentGateway = isOurAccount && form.transfer_method === "بوابة دفع";

  const remainingAfterThisPayment = useMemo(
    () => commissionBalanceAfterPaid(form.our_commission, form.paid_amount),
    [form.our_commission, form.paid_amount],
  );
  const fullyPaid = form.paid_amount !== "" && remainingAfterThisPayment <= 0;
  const showNextPaymentFields =
    !form.is_settlement
    && !fullyPaid
    && remainingAfterThisPayment > 0
    && Number(form.next_payment_amount || remainingAfterThisPayment) > 0;
  const showSettlement = !fullyPaid;

  const set = (key, val) => setForm((p) => ({ ...p, [key]: val }));

  const applyPriceAndCommission = useCallback((priceVal, keepManual = false) => {
    setForm((p) => ({
      ...p,
      total_price: priceVal != null && priceVal !== "" ? String(priceVal) : "",
      our_commission: keepManual ? p.our_commission : calcCommission15(priceVal),
    }));
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setShowConfirm(false);
    setCommissionManual(false);
    setUseOtherSender(false);
    setShowOtherSales(false);
    setSelectedAccountKey("");
    setTripSalesIds([]);
    setForm({
      ...EMPTY_FORM,
      trip_id: fixedTripId ? String(fixedTripId) : "",
      driver_id: fixedDriverId ? String(fixedDriverId) : "",
      transfer_image: null,
    });

    const ctrl = new AbortController();
    setDriversLoading(true);
    fetchAllDrivers(ctrl.signal)
      .then(setDrivers)
      .catch(() => setDrivers([]))
      .finally(() => setDriversLoading(false));

    setBanksLoading(true);
    fetchBanks(ctrl.signal)
      .then(setBanks)
      .catch(() => setBanks([]))
      .finally(() => setBanksLoading(false));

    setSalesLoading(true);
    fetchSalesList()
      .then(async (list) => {
        setSalesList(list);
        try {
          const grouped = await loadPlatformAccountsWithMembers(list);
          setPlatformAccountsGrouped(Array.isArray(grouped) ? grouped : []);
        } catch {
          setPlatformAccountsGrouped([]);
        }
      })
      .catch(() => {
        setSalesList([]);
        setPlatformAccountsGrouped([]);
      })
      .finally(() => setSalesLoading(false));

    fetchUnpaidApprovedPaymentRequests(ctrl.signal)
      .then(({ brokerWithdrawals, refunds }) => {
        setBrokerWithdrawRows(brokerWithdrawals);
        setRefundEditRows(refunds);
      })
      .catch(() => {
        setBrokerWithdrawRows([]);
        setRefundEditRows([]);
      });

    const tripIdToLoad = fixedTripId;
    if (tripIdToLoad) {
      fetchTripDetailsById(tripIdToLoad)
        .then(({ trip }) => {
          setTripSalesIds(salesIdsOnTrip(trip));
          const price = trip?.total_price ?? trip?.price ?? tripTotalPrice ?? "";
          applyPriceAndCommission(price);
        })
        .catch(() => {
          setTripSalesIds([]);
          if (tripTotalPrice != null && tripTotalPrice !== "") {
            applyPriceAndCommission(tripTotalPrice);
          }
        });
    } else if (tripTotalPrice != null && tripTotalPrice !== "") {
      applyPriceAndCommission(tripTotalPrice);
    }

    return () => ctrl.abort();
  }, [isOpen, fixedTripId, fixedDriverId, tripTotalPrice, applyPriceAndCommission]);

  const selectedAssignDriver = useMemo(
    () => drivers.find((d) => String(d.id) === String(form.driver_id)),
    [drivers, form.driver_id]
  );

  const assignTripIdForBroker = form.trip_id || fixedTripId;

  const recipientSearchList = useMemo(() => {
    if (form.recipient_mode === "بعمولة") {
      return listApprovedBrokerRecipients(brokerWithdrawRows);
    }
    if (form.recipient_mode === "استرداد") {
      return listApprovedRefundRecipients(refundEditRows);
    }
    return drivers;
  }, [form.recipient_mode, brokerWithdrawRows, refundEditRows, assignTripIdForBroker, drivers]);

  const selectedOtherRecipient = useMemo(
    () =>
      recipientSearchList.find((d) => String(d.id) === String(form.recipient_driver_id)),
    [recipientSearchList, form.recipient_driver_id],
  );

  useEffect(() => {
    if (!selectedAssignDriver) return;
    let cancelled = false;
    const driverId = selectedAssignDriver.id;

    const applyBalance = (driver) => {
      if (cancelled || !driver) return;
      const banking = getDriverBankingData(driver);
      setForm((current) => ({
        ...current,
        driver_balance: String(banking.balance),
        driver_banking_status: banking.bankingStatus,
      }));
    };

    applyBalance(selectedAssignDriver);

    fetchDriverById(driverId)
      .then((fresh) => {
        if (cancelled || !fresh) return;
        const merged = mergeDriverFinancialFields(selectedAssignDriver, fresh);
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
  }, [selectedAssignDriver?.id]);

  const assignDriverName = fromDriverPage
    ? driverName || ""
    : selectedAssignDriver
      ? getDriverName(selectedAssignDriver)
      : "";

  const tripSenderAccount = useMemo(() => {
    if (fromDriverPage && fixedDriverId) {
      const d = drivers.find((x) => String(x.id) === String(fixedDriverId));
      return d ? getDriverBankAccount(d) || "" : "";
    }
    return selectedAssignDriver ? getDriverBankAccount(selectedAssignDriver) || "" : "";
  }, [fromDriverPage, fixedDriverId, drivers, selectedAssignDriver]);

  const selectedSender = useMemo(
    () => drivers.find((d) => String(d.id) === String(form.sender_driver_id)),
    [drivers, form.sender_driver_id]
  );

  const selectedBank = useMemo(
    () => banks.find((b) => String(b.id) === String(form.bank_id)),
    [banks, form.bank_id]
  );

  // الأكونتات المجمّعة من قائمة الموظفين
  const groupedAccounts = useMemo(() => {
    if (platformAccountsGrouped.length) return platformAccountsGrouped;
    const enriched = salesList.map((s) => enrichUserWithAccount(s));
    return groupUsersByAccount(enriched);
  }, [salesList, platformAccountsGrouped]);

  // الموظفين داخل الأكونت المختار
  const membersInSelectedAccount = useMemo(() => {
    if (!selectedAccountKey) return [];
    const account = groupedAccounts.find((a) => a.accountKey === selectedAccountKey);
    return account?.members ?? [];
  }, [groupedAccounts, selectedAccountKey]);

  useEffect(() => {
    if (!isOpen || !isBankTransfer || banksLoading) return;
    const activeBanks = getActiveBanks(banks);
    if (!activeBanks.length) return;
    setForm((current) => {
      if (current.bank_id && activeBanks.some((b) => String(b.id) === String(current.bank_id))) {
        return current;
      }
      return { ...current, ...applyBankSelection(activeBanks[0]) };
    });
  }, [isOpen, isBankTransfer, banks, banksLoading]);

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
      if (createdId && selectFn) selectFn(createdId);
    } catch {
      if (createdId && selectFn) selectFn(createdId);
    } finally {
      pendingDriverSelectRef.current = null;
      setAddDriverPhone("");
      setShowAddDriver(false);
    }
  };

  const handlePriceChange = (val) => {
    setForm((p) => {
      const our_commission = commissionManual ? p.our_commission : calcCommission15(val);
      return {
        ...p,
        total_price: val,
        our_commission,
        next_payment_amount: nextPaymentFromCommission(p, our_commission),
      };
    });
  };

  const handleAssignDriverChange = (driverId) => {
    const driver = drivers.find((item) => String(item.id) === String(driverId));
    const banking = driver ? getDriverBankingData(driver) : null;
    setForm((current) => ({
      ...current,
      driver_id: driverId,
      driver_balance: banking ? String(banking.balance) : "",
      driver_banking_status: bankingStatusFromBalance(banking?.balance ?? 0),
    }));
  };

  const handleAssignedBalanceChange = (value) => {
    const balance = Number(value);
    const n = Number.isFinite(balance) ? balance : 0;
    setForm((current) => ({
      ...current,
      driver_balance: value,
      driver_banking_status: bankingStatusFromBalance(n),
    }));
  };

  const handleRequestApprovalAssign = () => {
    if (!resolvedDriverId) {
      toast.error("اختر السائق أولاً");
      return;
    }
    setShowConfirm(true);
  };

  const handleCommissionChange = (val) => {
    setCommissionManual(true);
    setForm((p) => ({
      ...p,
      our_commission: val,
      next_payment_amount: nextPaymentFromCommission(p, val),
    }));
  };

  const handleRecipientTypeChange = (type) => {
    setUseOtherSender(false);
    setForm((p) => ({
      ...p,
      recipient_type: type,
      transfer_method: "",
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
      transfer_image: null,
    }));
  };

  const handleTransferMethodChange = (method) => {
    setUseOtherSender(false);
    const tripDriverId = form.driver_id || (fixedDriverId ? String(fixedDriverId) : "");
    setForm((p) => ({
      ...p,
      transfer_method: method,
      sender_driver_id: method === "تحويل بنكي" || method === "بوابة دفع" ? tripDriverId : "",
      recipient_driver_id: "",
      trip_edit_request_id: "",
      recipient_mode: "",
      cash_recipient_name: "",
      custom_sender_name: "",
      bank_id: "",
      bank_name: "",
      recipient_account: "",
      commission_transfer_date: "",
      transfer_image: null,
    }));
  };

  const handleSenderChange = (driverId) => {
    const driver = drivers.find((d) => String(d.id) === String(driverId));
    setForm((p) => ({
      ...p,
      sender_driver_id: driverId,
      custom_sender_name: driver ? getDriverName(driver) : p.custom_sender_name,
      account_number: driver ? getDriverBankAccount(driver) : "",
    }));
  };

  const enableOtherSender = () => {
    setUseOtherSender(true);
    setForm((p) => ({
      ...p,
      sender_driver_id: "",
      custom_sender_name: "",
      account_number: "",
    }));
  };

  const restoreTripSender = () => {
    setUseOtherSender(false);
    const id = form.driver_id || (fixedDriverId ? String(fixedDriverId) : "");
    if (!id) return;
    const driver =
      drivers.find((d) => String(d.id) === String(id)) ||
      (fromDriverPage ? { id: fixedDriverId, name: driverName } : null);
    setForm((p) => ({
      ...p,
      sender_driver_id: id,
      custom_sender_name: "",
    }));
  };

  const resolvedTripId = fromTripPage ? String(fixedTripId) : form.trip_id.trim();
  const resolvedDriverId = fromDriverPage ? String(fixedDriverId) : form.driver_id;

  const resolveSenderName = () => {
    if (useOtherSender) {
      return (
        form.custom_sender_name.trim() ||
        (selectedSender ? getDriverName(selectedSender) : "")
      );
    }
    return assignDriverName || (selectedSender ? getDriverName(selectedSender) : "");
  };

  const handleSubmit = async () => {
    if (!resolvedTripId) {
      toast.error("يرجى إدخال رقم الرحلة");
      return;
    }
    if (!resolvedDriverId) {
      toast.error("يرجى اختيار السائق");
      return;
    }
    if (!form.recipient_type) {
      toast.error("اختر نوع المستلم");
      return;
    }
    if (isOurAccount && !form.transfer_method) {
      toast.error("اختر طريقة الدفع");
      return;
    }
    if (isBankTransfer && !form.bank_id) {
      toast.error("اختر بنك المستلم");
      return;
    }
    if (isBankTransfer && !form.commission_transfer_date) {
      toast.error("اختر تاريخ التحويل");
      return;
    }
    if ((isPaymentGateway || isCash) && !form.commission_transfer_date) {
      toast.error(isCash ? "اختر تاريخ الاستلام" : "اختر تاريخ التحويل");
      return;
    }
    if (isCash && !form.cash_recipient_name.trim()) {
      toast.error("أدخل اسم المستلم");
      return;
    }
    if (isOtherRecipient) {
      if (!form.recipient_mode) {
        toast.error("اختر استرداد أو عمولة وسيط");
        return;
      }
      const requestId = form.trip_edit_request_id || form.recipient_driver_id;
      if (!requestId) {
        toast.error(
          form.recipient_mode === "بعمولة"
            ? "اختر وسيطاً (الاسم والمبلغ)"
            : "اختر طلب استرداد (الاسم والمبلغ)",
        );
        return;
      }
    }
    const senderName = resolveSenderName();
    if ((isOtherRecipient || isBankTransfer || isPaymentGateway || isCash) && !senderName?.trim()) {
      toast.error("أدخل اسم المرسل");
      return;
    }

    if (form.paid_amount !== "") {
      const commissionCap = Number(form.our_commission) || 0;
      const paidNum = Number(form.paid_amount) || 0;
      if (commissionCap > 0 && paidNum > commissionCap) {
        toast.error("المبلغ المدفوع من العمولة — لا يمكن أن يتجاوز عمولتنا");
        return;
      }
    }

    const receiverName =
      form.cash_recipient_name?.trim()
      || selectedOtherRecipient?.name
      || (selectedOtherRecipient ? getDriverName(selectedOtherRecipient) : "")
      || undefined;

    const additionalRaw = showOtherSales && form.sales_id ? String(form.sales_id) : "";
    const additionalPk = additionalRaw ? resolveSalesRecordId(salesList, additionalRaw) : null;
    if (showOtherSales && additionalRaw && !additionalPk) {
      toast.error("معرّف الموظف غير صالح — اختر موظفاً من قائمة المبيعات");
      return;
    }

    const { sales_pk: currentSalesPk, account_id: actorAccountId } =
      resolveAssignmentActors(salesList, groupedAccounts);

    const paidNum = Number(form.paid_amount) || 0;
    const currentWallet = parseWalletBalance(form.driver_balance);
    const nextWalletBalance = isBalanceRecipient
      ? (Number.isFinite(currentWallet) ? currentWallet : 0) - paidNum
      : (Number.isFinite(currentWallet) ? currentWallet : NaN);
    // المديونية للواجهة / مسار الموافقة من الرصيد الحالي قبل الخصم
    const driverIsDebtor = isWalletBalanceDebtor(form.driver_balance);
    const bankingStatus = bankingStatusFromBalance(
      isBalanceRecipient && Number.isFinite(nextWalletBalance)
        ? nextWalletBalance
        : form.driver_balance,
    );
    const walletParsed = isBalanceRecipient
      ? nextWalletBalance
      : parseWalletBalance(form.driver_balance);
    const selectedPlatformAccountId =
      showOtherSales && String(selectedAccountKey ?? "").startsWith("api-")
        ? String(selectedAccountKey).slice(4)
        : groupedAccounts.find((a) => a.accountKey === selectedAccountKey)?.apiAccountId;

    const additionalUid =
      showOtherSales && additionalRaw
        ? resolveSalesUidForApi(salesList, additionalRaw)
        : "";
    const assigned_to =
      additionalUid && additionalPk && additionalPk !== currentSalesPk
        ? additionalUid
        : undefined;
    const account_to =
      assigned_to && selectedPlatformAccountId != null && selectedPlatformAccountId !== ""
        ? String(selectedPlatformAccountId)
        : undefined;

    const tracking_account_id =
      actorAccountId != null && actorAccountId !== ""
        ? String(actorAccountId)
        : undefined;

    const senderAccount = useOtherSender
      ? String(form.account_number ?? "").trim()
      : (tripSenderAccount || "");

    if (isBalanceRecipient && !senderAccount) {
      toast.error("لا يوجد آيبان مسجّل لسائق الإسناد — أضفه من ملف السائق أو اختر مرسل آخر");
      return;
    }
    if ((isBankTransfer || isPaymentGateway) && !useOtherSender && !senderAccount) {
      toast.error("لا يوجد آيبان مسجّل لسائق الإسناد");
      return;
    }

    setLoading(true);
    try {
      const actor = await fetchApiActorContext();
      if (!actor.sales_id) {
        toast.error("لا يمكن تحديد الموظف — سجّل الدخول مرة أخرى");
        return;
      }
      const json = await assignDriverV2(resolvedTripId, {
        driver_id: resolvedDriverId,
        sales_id: actor.sales_id,
        sale_id: actor.sales_id,
        total_price: form.total_price,
        our_commission: form.our_commission,
        paid_amount: form.paid_amount,
        recipient_type: form.recipient_type,
        transfer_method: form.transfer_method,
        commission_transfer_date: form.commission_transfer_date,
        sender_name: senderName,
        custom_sender_name: form.custom_sender_name,
        account_number: senderAccount,
        from_account: senderAccount,
        recipient_account: form.recipient_account,
        to_account: isOtherRecipient ? (form.recipient_account?.trim() || undefined) : undefined,
        bank_id: form.bank_id,
        cash_recipient_name: form.cash_recipient_name,
        receiver_name: receiverName,
        recipient_mode: form.recipient_mode,
        payment_type: isOtherRecipient
          ? (form.recipient_mode === "بعمولة"
            ? "broker_commission"
            : form.recipient_mode === "استرداد"
              ? "refund"
              : undefined)
          : undefined,
        trip_edit_request_id: form.trip_edit_request_id || form.recipient_driver_id,
        transfer_image: form.transfer_image,
        next_payment_date: form.is_settlement || !showNextPaymentFields ? "" : form.next_payment_date,
        next_payment_amount: form.is_settlement || !showNextPaymentFields ? "" : form.next_payment_amount,
        is_settlement: showSettlement && Boolean(form.is_settlement),
        notes: form.notes,
        assigned_to,
        account_to,
        account_id: tracking_account_id,
        wallet_balance: Number.isFinite(walletParsed) ? walletParsed : form.driver_balance,
        banking_status: isBalanceRecipient ? bankingStatus : undefined,
        driver_banking_status: isBalanceRecipient ? bankingStatus : undefined,
      });

      const pendingApproval = isAssignPendingApprovalResponse(json, { driverIsDebtor });
      // لا نحدّث الرصيد محلياً قبل الموافقة — يُطبَّق من changes بعد القبول
      if (!pendingApproval && isBalanceRecipient && Number.isFinite(nextWalletBalance)) {
        saveDriverBankingData(resolvedDriverId, {
          balance: nextWalletBalance,
          bankingStatus,
        });
      }

      if (!pendingApproval) {
        toast.success(json.message || "تم إسناد الرحلة بنجاح");
      }
      window.dispatchEvent(new CustomEvent("trips-list-refresh"));
      window.dispatchEvent(new CustomEvent("drivers-list-refresh"));

      const selectedDriver = fromDriverPage
        ? { id: fixedDriverId, name: driverName }
        : drivers.find((d) => String(d.id) === resolvedDriverId);

      onSuccess?.({
        ...json,
        pendingApproval,
        trip_id: resolvedTripId,
        driver_id: pendingApproval ? undefined : resolvedDriverId,
        driver: pendingApproval
          ? null
          : (json?.driver ?? json?.data?.driver ?? selectedDriver ?? null),
      });
      onClose();
    } catch (err) {
      toast.error(err.message || "حدث خطأ أثناء الإسناد");
    } finally {
      setLoading(false);
      setShowConfirm(false);
    }
  };

  const inputCls = `${modalInputClass} text-right`;
  const driverSelectProps = {
    drivers,
    loading: driversLoading,
    disabled: loading,
    canAddDriver,
  };

  const renderAssignedDriverBalance = () => {
    if (!resolvedDriverId) return null;
    const isDebtor = isWalletBalanceDebtor(form.driver_balance);
    return (
      <ModalField label="رصيد السائق الحالي">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={form.driver_balance}
              onChange={(e) => handleAssignedBalanceChange(e.target.value)}
              className={`${inputCls} flex-1`}
              placeholder="0"
              disabled={loading}
            />
            <span className={`shrink-0 rounded-lg px-3 py-2 text-xs font-bold ${
              isDebtor ? "bg-red-50 text-red-600" : "bg-green-50 text-green-600"
            }`}>
              {isDebtor ? "غير مؤهل" : "مؤهل"}
            </span>
          </div>
          {isDebtor && (
            <>
              <p className="text-[11px] text-red-600 text-right leading-relaxed">
                السائق غير مؤهل — بعد إكمال بيانات الإسناد يُرسل طلب موافقة للإدارة (إسناد سائق).
              </p>
              <button
                type="button"
                onClick={handleRequestApprovalAssign}
                disabled={loading}
                className="w-full rounded-xl bg-red-600 px-3 py-2.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                إرسال طلب موافقة
              </button>
            </>
          )}
        </div>
      </ModalField>
    );
  };

  const renderSenderField = (label = "اسم المرسل") => (
    <>
      <ModalField label={label} required>
        {!useOtherSender ? (
          <div className="flex gap-2 items-stretch">
            <input
              type="text"
              value={assignDriverName || "—"}
              readOnly
              className={`${readOnlyInputClass} flex-1`}
              placeholder="اختر السائق أولاً"
            />
            <button
              type="button"
              onClick={enableOtherSender}
              disabled={loading}
              className="shrink-0 px-3 py-2 rounded-xl border border-[#c9a84c] text-[#c9a84c] text-xs font-bold hover:bg-amber-50 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              مرسل آخر
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              onClick={restoreTripSender}
              disabled={loading || !(form.driver_id || fixedDriverId)}
              className="text-[11px] text-[#c9a84c] font-semibold hover:underline disabled:opacity-40"
            >
              الرجوع لسائق الإسناد
            </button>
            <input
              type="text"
              value={form.custom_sender_name}
              onChange={(e) => set("custom_sender_name", e.target.value)}
              placeholder="اكتب اسم المرسل..."
              className={inputCls}
              disabled={loading}
            />
            <DriverSearchSelect
              {...driverSelectProps}
              value={form.sender_driver_id}
              onChange={handleSenderChange}
              placeholder="أو ابحث واختر سائق..."
              onAddDriver={(q) => openAddDriver(handleSenderChange, q)}
            />
          </div>
        )}
      </ModalField>
      <ModalField label="الآيبان" hint="من حساب المرسل (from account)">
        <input
          type="text"
          value={useOtherSender ? form.account_number : (tripSenderAccount || "—")}
          onChange={(e) => set("account_number", e.target.value)}
          readOnly={!useOtherSender}
          className={useOtherSender ? inputCls : readOnlyInputClass}
          placeholder={useOtherSender ? "آيبان المرسل" : "—"}
          disabled={loading}
          dir="ltr"
        />
      </ModalField>
    </>
  );

  if (showConfirm) {
    const debtorConfirm = isWalletBalanceDebtor(form.driver_balance);
    return (
      <AppModal
        isOpen={isOpen}
        onClose={() => setShowConfirm(false)}
        title={debtorConfirm ? "تأكيد طلب الموافقة" : "تأكيد الإسناد"}
        isSubmitting={loading}
        size="sm"
        zIndex={zIndex}
      >
        <p className="text-sm text-gray-700 text-center py-2 leading-relaxed">
          {debtorConfirm ? (
            <>
              السائق <span className="font-semibold text-red-600">غير مؤهل</span> (رصيد سالب).
              <br />
              سيتم إرسال طلب موافقة على إسناد الرحلة #{resolvedTripId}
              {assignDriverName ? ` إلى ${assignDriverName}` : ""} للإدارة.
            </>
          ) : (
            <>
              هل تريد إسناد الرحلة #{resolvedTripId}
              {assignDriverName ? ` إلى السائق ${assignDriverName}` : ""}؟
            </>
          )}
        </p>
        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="flex-1 py-3 rounded-xl bg-[#4a4644] text-white text-sm font-semibold hover:bg-black transition-colors disabled:opacity-60"
          >
            {loading ? "جاري الإرسال..." : debtorConfirm ? "نعم، إرسال الطلب" : "نعم، تأكيد"}
          </button>
          <button
            type="button"
            onClick={() => setShowConfirm(false)}
            disabled={loading}
            className="flex-1 py-3 rounded-xl border border-gray-300 text-gray-600 text-sm font-semibold hover:bg-gray-50 transition-colors"
          >
            إلغاء
          </button>
        </div>
      </AppModal>
    );
  }

  return (
    <>
      <AppModal
        isOpen={isOpen}
        onClose={onClose}
        title="إسناد رحلة"
        subtitle={fromDriverPage && driverName ? `السائق: ${driverName}` : undefined}
        size="lg"
        zIndex={zIndex}
        footer={
          <button
            type="button"
            onClick={() => setShowConfirm(true)}
            className="w-full py-3 text-sm font-bold text-white rounded-xl bg-[#4a4644] hover:bg-black transition-colors"
          >
            إسناد الرحلة
          </button>
        }
      >
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-3 shadow-sm">
            <h4 className="text-sm font-bold text-[#c9a84c] text-right">معلومات الإسناد</h4>

            {fromDriverPage ? (
              <>
                <ModalField label="السائق">
                  <input type="text" value={driverName || fixedDriverId} readOnly className={`${inputCls} bg-gray-50`} />
                </ModalField>
                {renderAssignedDriverBalance()}
                <ModalField label="رقم الرحلة" required>
                  <input
                    type="number"
                    placeholder="مثال: 297"
                    value={form.trip_id}
                    onChange={(e) => {
                      set("trip_id", e.target.value);
                    }}
                    onBlur={() => {
                      const id = form.trip_id.trim();
                      if (!id) return;
                      fetchTripDetailsById(id)
                        .then(({ trip }) => {
                          setTripSalesIds(salesIdsOnTrip(trip));
                          const price = trip?.total_price ?? trip?.price ?? "";
                          if (price !== "") applyPriceAndCommission(price, commissionManual);
                        })
                        .catch(() => setTripSalesIds([]));
                    }}
                    className={inputCls}
                  />
                </ModalField>
              </>
            ) : (
              <>
                <ModalField label="رقم الرحلة">
                  <input type="text" value={`#${fixedTripId}`} readOnly className={`${inputCls} bg-gray-50`} />
                </ModalField>
                <ModalField label="اختر السائق" required>
                  <DriverSearchSelect
                    {...driverSelectProps}
                    value={form.driver_id}
                    onChange={handleAssignDriverChange}
                    onAddDriver={(q) => openAddDriver(handleAssignDriverChange, q)}
                  />
                </ModalField>
                {renderAssignedDriverBalance()}
              </>
            )}

            <ModalField label="مندوب خدمة العملاء">
              {getCurrentSale()?.name && (
                <p className="text-xs text-gray-600 text-right mb-2">
                  مندوب الإسناد (أنت): <span className="font-semibold">{getCurrentSale().name}</span>
                </p>
              )}
              {!showOtherSales ? (
                <button
                  type="button"
                  onClick={() => setShowOtherSales(true)}
                  disabled={loading}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#c9a84c] text-[#c9a84c] text-sm font-bold hover:bg-amber-50 transition-colors disabled:opacity-50"
                >
                  يوجد موظف آخر
                </button>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowOtherSales(false);
                        setSelectedAccountKey("");
                        set("sales_id", "");
                      }}
                      disabled={loading}
                      className="text-[11px] text-gray-400 font-semibold hover:text-red-500 disabled:opacity-40"
                    >
                      إلغاء
                    </button>
                    <p className="text-[11px] text-gray-500 font-bold">اختر الأكونت</p>
                  </div>
                  <AccountSearchSelect
                    accounts={groupedAccounts}
                    value={selectedAccountKey}
                    onChange={(key) => {
                      setSelectedAccountKey(key);
                      set("sales_id", "");
                    }}
                    loading={salesLoading}
                    disabled={loading}
                  />
                  {selectedAccountKey && (
                    <>
                      <p className="text-[11px] text-gray-500 font-bold text-right pt-1">اختر الموظف</p>
                      <SalesInAccountSelect
                        members={membersInSelectedAccount}
                        value={form.sales_id}
                        onChange={(id) => {
                          const pk = resolveSalesRecordId(salesList, id);
                          if (!pk) {
                            toast.error("لا يمكن استخدام هذا الموظف — اختر موظفاً من سجلات المبيعات");
                            return;
                          }
                          set("sales_id", pk);
                        }}
                        disabled={loading}
                      />
                      {form.sales_id && (
                        <p className="text-[11px] text-emerald-700 text-right mt-1">
                          ستُسجَّل الرحلة مشتركة بينك وبين الموظف المختار في المبيعات.
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </ModalField>
          </div>

          <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-3 shadow-sm">
            <h4 className="text-sm font-bold text-[#c9a84c] text-right">التفاصيل المالية</h4>
            <div className="grid grid-cols-2 gap-3">
              <ModalField label="سعر الرحلة">
                <input
                  type="number"
                  placeholder="السعر الكامل"
                  value={form.total_price}
                  onChange={(e) => handlePriceChange(e.target.value)}
                  className={inputCls}
                />
              </ModalField>
              <ModalField label="عمولتنا (15%)">
                <input
                  type="number"
                  placeholder="تُحسب تلقائياً"
                  value={form.our_commission}
                  onChange={(e) => handleCommissionChange(e.target.value)}
                  className={inputCls}
                />
              </ModalField>
              <ModalField
                label="المبلغ المدفوع"
                hint="من عمولتنا — وليس من سعر الرحلة الكامل"
              >
                <input
                  type="number"
                  placeholder="المدفوع من العمولة"
                  value={form.paid_amount}
                  onChange={(e) => {
                    const paid = e.target.value;
                    const commission = Number(form.our_commission) || 0;
                    const remaining = commissionBalanceAfterPaid(commission, paid);
                    setForm((p) => ({
                      ...p,
                      paid_amount: paid,
                      next_payment_amount:
                        paid !== "" && commission > 0 ? String(remaining) : p.next_payment_amount,
                    }));
                  }}
                  className={inputCls}
                />
              </ModalField>
              <ModalField label="نوع المستلم">
                <select
                  value={form.recipient_type}
                  onChange={(e) => handleRecipientTypeChange(e.target.value)}
                  className={`${inputCls} appearance-none`}
                >
                  <option value="" disabled hidden>اختر</option>
                  <option value="حسابنا">حسابنا</option>
                  <option value="رصيد">رصيد</option>
                  <option value="غير">غير</option>
                </select>
              </ModalField>
            </div>

            {isOurAccount && (
              <ModalField label="طريقة الدفع">
                <select
                  value={form.transfer_method}
                  onChange={(e) => handleTransferMethodChange(e.target.value)}
                  className={`${inputCls} appearance-none`}
                >
                  <option value="" disabled hidden>اختر</option>
                  <option value="تحويل بنكي">تحويل بنكي</option>
                  <option value="كاش">كاش</option>
                  <option value="بوابة دفع">بوابة دفع</option>
                </select>
              </ModalField>
            )}

            {(isBankTransfer || isPaymentGateway) && (
              <div className="space-y-3">
                <ModalField label="تاريخ التحويل">
                  <DateField
                    value={form.commission_transfer_date}
                    onChange={(v) => set("commission_transfer_date", v)}
                    disabled={loading}
                  />
                </ModalField>
                {renderSenderField()}
                {isBankTransfer && (
                  <ModalField label="بيانات البنك المستلم">
                    <BankReadOnlyFields
                      bank={selectedBank}
                      banks={getActiveBanks(banks)}
                      loading={banksLoading}
                      inputClass={inputCls}
                      readOnlyInputClass={readOnlyInputClass}
                      disabled={loading}
                      onBankChange={(next) => {
                        setForm((prev) => ({ ...prev, ...applyBankSelection(next) }));
                      }}
                    />
                  </ModalField>
                )}
                <ModalField label="صورة التحويل">
                  <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-500 hover:bg-gray-50">
                    <Upload className="w-4 h-4 text-gray-400" />
                    <span>{form.transfer_image ? form.transfer_image.name : "اختر الملف"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => set("transfer_image", e.target.files?.[0] ?? null)}
                    />
                  </label>
                </ModalField>
              </div>
            )}

            {isCash && (
              <div className="space-y-3">
                <ModalField label="تاريخ الاستلام">
                  <DateField
                    value={form.commission_transfer_date}
                    onChange={(v) => set("commission_transfer_date", v)}
                    disabled={loading}
                  />
                </ModalField>
                <ModalField label="اسم السائق">
                  <div className="flex gap-2 items-stretch">
                    <input
                      type="text"
                      value={assignDriverName || "—"}
                      readOnly
                      className={`${readOnlyInputClass} flex-1`}
                    />
                    <button
                      type="button"
                      onClick={enableOtherSender}
                      disabled={loading}
                      className="shrink-0 px-3 py-2 rounded-xl border border-[#c9a84c] text-[#c9a84c] text-xs font-bold hover:bg-amber-50 transition-colors whitespace-nowrap"
                    >
                      مرسل آخر
                    </button>
                  </div>
                  {useOtherSender && (
                    <div className="mt-2 space-y-2">
                      <button
                        type="button"
                        onClick={restoreTripSender}
                        className="text-[11px] text-[#c9a84c] font-semibold hover:underline"
                      >
                        الرجوع لسائق الإسناد
                      </button>
                      <DriverSearchSelect
                        {...driverSelectProps}
                        value={form.sender_driver_id}
                        onChange={handleSenderChange}
                        onAddDriver={(q) => openAddDriver(handleSenderChange, q)}
                      />
                    </div>
                  )}
                </ModalField>
                <ModalField label="اسم المستلم">
                  <input
                    type="text"
                    value={form.cash_recipient_name}
                    onChange={(e) => set("cash_recipient_name", e.target.value)}
                    placeholder="ادخل اسم المستلم"
                    className={inputCls}
                  />
                </ModalField>
              </div>
            )}

            {isBalanceRecipient && (
              <div className="space-y-3">{renderSenderField()}</div>
            )}

            {isOtherRecipient && (
              <div className="space-y-3">
                {renderSenderField("اسم المرسل")}
                <ModalField label="اسم المستلم">
                  <div className="flex gap-2 mb-2">
                    {[
                      { value: "استرداد", label: "استرداد" },
                      { value: "بعمولة", label: "عمولة وسيط" },
                    ].map(({ value, label }) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            recipient_mode: value,
                            recipient_driver_id: "",
                            trip_edit_request_id: "",
                          }))
                        }
                        className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-colors ${
                          form.recipient_mode === value
                            ? "bg-[#c9a84c] text-white shadow-sm"
                            : "border border-gray-200 text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {form.recipient_mode ? (
                    <>
                      <DriverSearchSelect
                        drivers={recipientSearchList}
                        loading={
                          form.recipient_mode === "بعمولة" || form.recipient_mode === "استرداد"
                            ? false
                            : driversLoading
                        }
                        disabled={loading}
                        canAddDriver={false}
                        value={form.recipient_driver_id}
                        onChange={(id) =>
                          setForm((p) => ({
                            ...p,
                            recipient_driver_id: id,
                            trip_edit_request_id: id,
                          }))
                        }
                        placeholder={
                          form.recipient_mode === "بعمولة"
                            ? "اختر وسيطاً (الاسم والمبلغ)..."
                            : form.recipient_mode === "استرداد"
                              ? "اختر طلب استرداد (الاسم والمبلغ)..."
                              : `ابحث عن مستلم (${form.recipient_mode})...`
                        }
                      />
                      {form.recipient_mode === "بعمولة" && !recipientSearchList.length && (
                        <p className="text-xs text-amber-700 text-right mt-1">
                          لا يوجد وسيط بسحب معتمد وغير مدفوع بعد الموافقة في مركز الموافقات.
                        </p>
                      )}
                      {form.recipient_mode === "استرداد" && !recipientSearchList.length && (
                        <p className="text-xs text-amber-700 text-right mt-1">
                          لا يوجد استرداد (سائق آخر) معتمد وغير مدفوع.
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-gray-400 text-right">اختر استرداد أو عمولة وسيط أولاً</p>
                  )}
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
                        value={form.next_payment_date}
                        onChange={(v) => set("next_payment_date", v)}
                        disabled={loading}
                      />
                    </div>
                  </div>
                  <ModalField label="مبلغ الدفعة القادمة">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="ادخل مبلغ الدفعة القادمة"
                      value={form.next_payment_amount}
                      onChange={(e) => set("next_payment_amount", e.target.value)}
                      className={inputCls}
                      disabled={loading}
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
                      setForm((p) => {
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
                    disabled={loading}
                    className={`w-full rounded-xl py-2.5 text-sm font-bold transition-all disabled:opacity-50 ${
                      form.is_settlement
                        ? "bg-[#c9a84c] text-white shadow-sm"
                        : "border border-gray-200 text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    تسوية
                  </button>
                  {form.is_settlement && (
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
                placeholder="ملاحظة (اختياري)"
                value={form.notes}
                onChange={(e) => set("notes", e.target.value)}
                className={`${inputCls} resize-none`}
              />
            </ModalField>
          </div>
        </div>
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
