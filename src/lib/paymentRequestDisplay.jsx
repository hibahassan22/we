import { formatApprovalChangeValue, resolveRequestSubmitter } from "./approvalChangeDisplay.js";

export const PAYMENT_RECEIVER_LABELS = {
  company: "حساب الشركة",
  wallet: "محفظة / رصيد",
  other: "طرف خارجي",
};

export const PAYMENT_TYPE_LABELS = {
  broker_commission: "عمولة وسيط",
  refund: "استرداد",
};

export const PAYMENT_TRANSFER_LABELS = {
  bank_transfer: "تحويل بنكي",
  cash: "كاش",
  payment_gateway: "بوابة دفع",
};

function fmtMoney(v) {
  if (v == null || v === "") return "—";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("ar-SA") : String(v);
}

function firstNonEmpty(...vals) {
  for (const v of vals) {
    if (v == null) continue;
    const s = String(v).trim();
    if (s !== "" && s !== "—") return s;
  }
  return null;
}

export function resolvePaymentCreatedBy(item, lookups = null) {
  return resolveRequestSubmitter(item, lookups);
}

/** مقدّم الطلب — سطر موحّد في مركز الموافقات والحسابات */
export function RequestSubmitterLine({ name, source, className = "text-sm text-gray-600 text-right" }) {
  const who = name && name !== "—" ? name : null;
  return (
    <p className={className}>
      <span className="text-gray-500">مقدّم الطلب : </span>
      {who ? (
        <>
          <span className="font-medium text-gray-800">{who}</span>
          {source ? <span className="text-gray-500 text-xs mr-1"> — {source}</span> : null}
        </>
      ) : (
        <span className="text-gray-400">غير مسجّل</span>
      )}
    </p>
  );
}

export function resolvePaymentApprovedBy(item) {
  return firstNonEmpty(
    item.approved_by_name,
    typeof item.approved_by === "string" ? item.approved_by : null,
    item.approved_by?.name,
    item.approver_name,
  );
}

/** سطر تفاصيل عربي: التسمية والقيمة معاً على اليمين */
export function PaymentDetailLine({ label, value, highlight = false }) {
  if (value == null || value === "") return null;
  return (
    <p
      className={`text-sm text-right leading-relaxed ${
        highlight ? "font-semibold text-gray-900 pb-1.5 border-b border-gray-200/80 mb-1" : "text-gray-800"
      }`}
    >
      <span className="text-gray-500 font-normal">{label} : </span>
      <span
        className={`${highlight ? "text-emerald-700" : ""} tabular-nums`}
        dir={/ر\.س|\d{4}-\d{2}/.test(String(value)) ? "ltr" : undefined}
      >
        {value}
      </span>
    </p>
  );
}

function pushBank(rows, push, item, lookups) {
  const bankLabel = formatApprovalChangeValue("bank_id", item.bank_id, lookups);
  const bank = firstNonEmpty(
    item.bank_name,
    item.driver?.bank_name,
    bankLabel !== "—" ? bankLabel : null,
  );
  push("البنك", bank);
}

function pushAccounts(rows, push, item) {
  push("من حساب", item.from_account ?? item.account_number);
  push("إلى حساب", item.to_account ?? item.recipient_account);
  push("رقم حساب المستلم", item.receiver_account_number);
}

export function paymentTypeDetailLabel(receiver, paymentType) {
  const pt = String(paymentType ?? "").toLowerCase();
  const rv = String(receiver ?? "").toLowerCase();
  if (rv === "other" && pt === "refund") return "استرداد — طرف خارجي";
  if (rv === "other" && pt === "broker_commission") return "عمولة وسيط — طرف خارجي";
  if (pt) return PAYMENT_TYPE_LABELS[pt] ?? paymentType;
  if (rv === "other") return "دفعة لطرف خارجي";
  return null;
}

export function buildPaymentDetailRows(item, lookups = null) {
  const rows = [];
  const receiver = String(item.receiver_type ?? "").toLowerCase();
  const paymentType = String(item.payment_type ?? "").toLowerCase();
  const transferMethod = String(item.transfer_method ?? "").toLowerCase();

  const push = (label, value) => {
    if (value == null || value === "") return;
    rows.push({ label, value: String(value) });
  };

  const paymentKind = paymentTypeDetailLabel(receiver, paymentType);
  if (paymentKind) {
    push("نوع الدفعة", paymentKind);
  } else if (receiver) {
    push("نوع المستلم", PAYMENT_RECEIVER_LABELS[receiver] ?? item.receiver_type);
  }

  push("من قام بتسجيل الدفعة", resolvePaymentCreatedBy(item, lookups));
  push("من وافق على الدفعة", resolvePaymentApprovedBy(item));

  push("اسم المرسل", item.sender_name);

  if (receiver === "company" && transferMethod) {
    push("طريقة التحويل", PAYMENT_TRANSFER_LABELS[transferMethod] ?? item.transfer_method);
    if (transferMethod === "bank_transfer") {
      pushAccounts(rows, push, item);
      pushBank(rows, push, item, lookups);
    }
    if (transferMethod === "cash") {
      push("اسم المستلم", item.receiver_name ?? item.cash_recipient_name);
    }
    if (transferMethod === "payment_gateway") {
      push("اسم المستلم", item.receiver_name);
    }
  }

  if (receiver === "wallet") {
    push("طريقة التحويل", "رصيد السائق / المحفظة");
    const driverObj = item.driver;
    const driverLabel =
      driverObj && typeof driverObj === "object"
        ? [driverObj.name, driverObj.last_name].filter(Boolean).join(" ").trim()
        : null;
    push(
      "إلى حساب",
      firstNonEmpty(
        item.to_account,
        driverLabel ? `محفظة السائق — ${driverLabel}` : null,
        item.receiver_name,
        "محفظة السائق",
      ),
    );
    push(
      "من حساب",
      firstNonEmpty(item.from_account, item.account_number, "حساب الشركة"),
    );
    pushBank(rows, push, item, lookups);
    if (item.wallet_balance != null && item.wallet_balance !== "") {
      push("رصيد المحفظة (بعد الدفعة)", `${fmtMoney(item.wallet_balance)} ر.س`);
    }
    if (item.banking_status) {
      push("الحالة البنكية", item.banking_status);
    }
  }

  if (receiver === "other") {
    if (item.trip_edit_request_id) {
      push("طلب تعديل مرتبط", `#${item.trip_edit_request_id}`);
    }
    push("اسم المستلم", item.receiver_name);
    pushAccounts(rows, push, item);
    pushBank(rows, push, item, lookups);
  }

  if (receiver !== "company" && receiver !== "wallet" && receiver !== "other") {
    pushAccounts(rows, push, item);
    pushBank(rows, push, item, lookups);
  }

  if (item.payment_date) {
    push("تاريخ الدفع", item.payment_date);
  }

  if (item.next_payment_date) {
    push("تاريخ الدفعة القادمة", item.next_payment_date);
  }
  if (item.next_payment_amount != null && item.next_payment_amount !== "") {
    push("مبلغ الدفعة القادمة", `${fmtMoney(item.next_payment_amount)} ر.س`);
  }

  if (item.is_settlement != null && item.is_settlement !== "") {
    const settled =
      item.is_settlement === 1 ||
      item.is_settlement === "1" ||
      item.is_settlement === true;
    push("تسوية", settled ? "نعم" : "لا");
  }

  if (item.notes) {
    push("ملاحظات", item.notes);
  }

  return rows;
}

export function resolvePaymentDriver(item, lookups = null) {
  const driverObj = item.driver;
  if (driverObj && typeof driverObj === "object") {
    const driverId = driverObj.id != null ? String(driverObj.id) : null;
    const driverName =
      [driverObj.name, driverObj.last_name].filter(Boolean).join(" ").trim() ||
      driverObj.name ||
      null;
    if (driverId || driverName) {
      return { driverId, driverName: driverName ?? "—" };
    }
  }

  const rawId = item.driver_id;
  const driverMap = lookups?.driverRecords;
  if (rawId != null && rawId !== "" && driverMap instanceof Map) {
    const d = driverMap.get(String(rawId));
    if (d && typeof d === "object") {
      const driverName = [d.name, d.last_name].filter(Boolean).join(" ").trim() || d.name || "—";
      return { driverId: String(d.id ?? rawId), driverName };
    }
  }

  if (rawId != null && rawId !== "") {
    const fromLookup = formatApprovalChangeValue("driver_id", rawId, lookups);
    const looksLikeId = /^[a-zA-Z0-9_-]{8,}$/.test(String(rawId));
    const nameFromItem = item.driver_name ?? item.sender_name;
    if (fromLookup !== "—" && fromLookup !== String(rawId)) {
      return { driverId: looksLikeId ? String(rawId) : null, driverName: fromLookup };
    }
    if (nameFromItem && !/^\d+$/.test(String(nameFromItem))) {
      return {
        driverId: looksLikeId ? String(rawId) : null,
        driverName: String(nameFromItem),
      };
    }
    return {
      driverId: looksLikeId ? String(rawId) : null,
      driverName: nameFromItem ? String(nameFromItem) : String(rawId),
    };
  }

  const sender = item.sender_name;
  if (sender) {
    return { driverId: null, driverName: String(sender) };
  }

  return { driverId: null, driverName: "—" };
}
