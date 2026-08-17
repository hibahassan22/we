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
  const salesByKey = lookups?.salesById ?? null;
  const fromActor = resolvePaymentActorName(item, salesByKey, lookups);
  if (fromActor) return fromActor;
  const sub = resolveRequestSubmitter(item, lookups);
  if (!sub || sub === "—") return "";
  if (/^موظف #/.test(String(sub))) return "";
  return sub;
}

/** مقدّم الطلب — سطر موحّد في مركز الموافقات والحسابات */
export function RequestSubmitterLine({
  name,
  source,
  account,
  className = "text-sm text-gray-600 text-right",
}) {
  const who = name && name !== "—" ? name : null;
  const acct = account && account !== "—" ? account : null;
  return (
    <div className={className}>
      <p>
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
      {acct ? (
        <p className="text-xs text-gray-500 mt-0.5">
          الأكونت : <span className="font-medium text-gray-800">{acct}</span>
        </p>
      ) : null}
    </div>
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

function safeLabelString(value) {
  if (value == null) return "";
  if (typeof value === "object") {
    return safeLabelString(value.name ?? value.full_name ?? value.fullName);
  }
  const s = String(value).trim();
  if (s === "[object Object]") return "";
  return s;
}

/** ليس اسماً معروضاً (معرّف موظف أو رقم حساب طويل) */
export function isOpaqueActorOrAccountLabel(value) {
  const s = safeLabelString(value);
  if (!s || s === "—") return true;
  if (/^موظف #\d+$/.test(s)) return true;
  if (/^abc[a-z0-9]{4,}$/i.test(s)) return true;
  const compact = s.replace(/\s/g, "");
  const digits = compact.replace(/\D/g, "");
  if (digits.length >= 8 && digits.length >= compact.length * 0.85) return true;
  return false;
}

function displayNameFromSalesKey(raw, salesByKey) {
  const s = safeLabelString(raw);
  if (!s) return "";
  const fromMap = salesByKey?.get?.(s);
  if (fromMap) return fromMap;
  if (!isOpaqueActorOrAccountLabel(s)) return s;
  return "";
}

/** اسم الموظف الذي نفّذ إضافة الدفعة/الإسناد — معرّف واحد (sales_id / sale_id) وليس كل موظفي الرحلة */
export function resolvePaymentActorName(payment, salesByKey, _lookups = null) {
  if (!payment || typeof payment !== "object") return "";

  for (const key of [
    "sales_id",
    "sale_id",
    "employee_id",
    "created_by_id",
    "user_id",
    "added_by_id",
    "approved_by_id",
    "performed_by_id",
  ]) {
    const id = payment[key];
    if (id == null || id === "") continue;
    const n = salesByKey?.get(String(id));
    if (n) return n;
  }

  for (const key of [
    "employee_name",
    "employeeName",
    "performed_by_name",
    "created_by_name",
    "approved_by_name",
    "sales_name",
    "added_by_name",
  ]) {
    const apiName = safeLabelString(payment[key]);
    if (!apiName) continue;
    const fromMap = displayNameFromSalesKey(apiName, salesByKey);
    if (fromMap) return fromMap;
  }

  const saleObj = payment.sale ?? payment.created_by ?? payment.approved_by ?? payment.sales;
  if (saleObj && typeof saleObj === "object" && !Array.isArray(saleObj)) {
    const id = saleObj.id ?? saleObj.sales_id ?? saleObj.sale_id;
    if (id != null && id !== "") {
      const fromId = salesByKey?.get(String(id));
      if (fromId) return fromId;
    }
    const name = safeLabelString(saleObj.name ?? saleObj.full_name);
    if (name && !isOpaqueActorOrAccountLabel(name)) return name;
  }

  return "";
}

/** أكونت المنصة — فقط ما أرسله الـ API (account_id / account_name) وليس استنتاجاً من عضوية الموظف */
export function resolvePaymentRecordAccountName(payment, accountsByKey) {
  if (!payment || typeof payment !== "object") return "";

  const direct = safeLabelString(
    payment.account_name
    ?? payment.platform_account_name
    ?? payment.account?.name,
  );
  if (direct && !isOpaqueActorOrAccountLabel(direct)) return direct;

  const aid = payment.account_id ?? payment.platform_account_id ?? payment.account?.id;
  if (aid != null && aid !== "") {
    const n = accountsByKey?.get(String(aid));
    if (n) return n;
  }

  return "";
}

/** اسم أكونت المنصة الذي نُفِّذت منه العملية (وليس رقم الحساب) */
export function resolvePaymentPlatformAccountName(payment, accountsByKey, saleToAccountName) {
  const strict = resolvePaymentRecordAccountName(payment, accountsByKey);
  if (strict) return strict;

  if (!payment || typeof payment !== "object") return "";

  for (const key of ["sales_id", "sale_id", "created_by_id", "user_id", "employee_id"]) {
    const sid = payment[key];
    if (sid == null || sid === "") continue;
    const acc = saleToAccountName?.get(String(sid));
    if (acc) return acc;
  }

  const acctNum = safeLabelString(payment.from_account ?? payment.account_number);
  if (acctNum && accountsByKey?.get(acctNum)) return accountsByKey.get(acctNum);

  return "";
}

/** سطر تفاصيل عربي: التسمية والقيمة معاً على اليمين */
export function PaymentDetailLine({ label, value, highlight = false, isImage = false }) {
  if (value == null || value === "" || value === "—") return null;

  const looksLikeImage =
    isImage
    || (typeof value === "string"
      && (/^https?:\/\//i.test(value) || value.startsWith("data:image") || value.startsWith("blob:"))
      && /\.(png|jpe?g|gif|webp|bmp)(\?|$)/i.test(value.split("?")[0]));

  if (looksLikeImage) {
    return (
      <div className="pt-2 text-right space-y-2">
        <p className="text-sm text-gray-500">{label} :</p>
        <a
          href={value}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block"
          title="فتح الصورة"
        >
          <img
            src={value}
            alt={label}
            className="max-h-40 max-w-full rounded-lg border border-gray-200 object-contain bg-white"
          />
        </a>
      </div>
    );
  }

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
  const paidAmount = Number(item.paid_amount ?? item.amount_paid ?? 0);
  const paidOk = Number.isFinite(paidAmount) ? paidAmount : 0;
  const hideCompanyReceiver = receiver === "company" && paidOk <= 0;

  if (paymentKind) {
    push("نوع الدفعة", paymentKind);
  } else if (receiver && !hideCompanyReceiver) {
    push("نوع المستلم", PAYMENT_RECEIVER_LABELS[receiver] ?? item.receiver_type);
  }

  push("من قام بتسجيل الدفعة", resolvePaymentCreatedBy(item, lookups));
  push("من وافق على الدفعة", resolvePaymentApprovedBy(item));

  push("اسم المرسل", item.sender_name);

  if (receiver === "company" && !hideCompanyReceiver && transferMethod) {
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
