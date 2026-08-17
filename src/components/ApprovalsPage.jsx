import { useState, useEffect, useCallback } from "react";
import { useGlobalSearch } from "../hooks/useGlobalSearch";
import { usePermissions } from "../hooks/usePermissions.js";
import { PERMISSIONS } from "../lib/permissions.js";
import { fetchAllRefunds } from "../services/refundService";
import {
  fetchPaymentRequests,
  approvePaymentRequest,
  rejectPaymentRequest,
  resolveDriverIdForTrip,
} from "../services/paymentRequestService";
import {
  fetchPassengerRequests,
  passengerRequestAction,
} from "../services/tripService.js";
import { fetchBrokerById, fetchPendingTripEditRequests, approveTripEditRequest, rejectTripEditRequest, resolveDriverIdFromEditRequest } from "../services/brokerService.js";
import { dispatchTripDriverAssigned } from "../services/tripService.js";
import { fetchSalesList } from "../services/salesService.js";
import { fetchAllDrivers } from "../services/driverSaleChatService.js";
import { fetchBanks } from "../services/bankService.js";
import { fetchPlatformAccounts } from "../services/platformAccountsService.js";
import { normalizeMediaUrl } from "../lib/driverMedia.js";
import RefundHandleModal from "./approvals/RefundHandleModal";
import { refundMethodLabel } from "../lib/refundMethods.js";
import {
  getDriverBankingData,
  saveDriverBankingData,
  bankingStatusFromBalance,
  parseWalletBalance,
} from "../lib/driverBanking.js";
import {
  APPROVAL_FIELD_LABELS,
  buildApprovalChanges,
  buildApprovalLookups,
  enrichApprovalLookups,
  enrichPaymentRequestLookups,
  formatApprovalChangeValue,
  isTripAssignDriverEdit,
  resolveRequestSubmitter,
  resolveTripEditSubmitter,
  resolveRequestSubmitterAccount,
  resolveRequestSourceLabel,
} from "../lib/approvalChangeDisplay.js";
import {
  buildPaymentDetailRows,
  PAYMENT_RECEIVER_LABELS,
  PAYMENT_TYPE_LABELS,
  PAYMENT_TRANSFER_LABELS,
  paymentTypeDetailLabel,
  PaymentDetailLine,
  RequestSubmitterLine,
  resolvePaymentCreatedBy,
} from "../lib/paymentRequestDisplay.jsx";

const STATUS_MAP = {
  pending: { label: "معلق", color: "bg-amber-100 text-amber-600" },
  approved: { label: "موافق", color: "bg-green-100 text-green-600" },
  rejected: { label: "مرفوض", color: "bg-red-100 text-red-500" },
  معلق: { label: "معلق", color: "bg-amber-100 text-amber-600" },
  موافق: { label: "موافق", color: "bg-green-100 text-green-600" },
  مرفوض: { label: "مرفوض", color: "bg-red-100 text-red-500" },
};

const FIELD_LABELS = {
  ...APPROVAL_FIELD_LABELS,
  amount: "مبلغ السحب المطلوب",
};

function paymentRequestTitle(item) {
  const receiver = String(item.receiver_type ?? "").toLowerCase();
  const paymentType = String(item.payment_type ?? "").toLowerCase();
  if (receiver === "other" && paymentType) {
    return `طلب دفعة — ${PAYMENT_TYPE_LABELS[paymentType] ?? item.payment_type}`;
  }
  if (receiver && PAYMENT_RECEIVER_LABELS[receiver]) {
    const method = item.transfer_method
      ? PAYMENT_TRANSFER_LABELS[String(item.transfer_method).toLowerCase()]
      : "";
    if (receiver === "company" && method) {
      return `طلب دفعة — ${PAYMENT_RECEIVER_LABELS.company} (${method})`;
    }
    return `طلب دفعة — ${PAYMENT_RECEIVER_LABELS[receiver]}`;
  }
  return "طلب دفعة جديدة";
}

function enrichPaymentRequestFromEdit(item, editRequestById) {
  const out = { ...item };
  const requestId = out.trip_edit_request_id ?? out.trip_edit_request?.id;
  if (requestId != null && editRequestById?.get) {
    const edit = editRequestById.get(String(requestId));
    if (edit) {
      if (!out.receiver_type) out.receiver_type = "other";
      const rt = String(edit.request_type ?? "").toLowerCase();
      if (!out.payment_type) {
        if (rt === "refund") out.payment_type = "refund";
        if (rt === "broker_withdraw") out.payment_type = "broker_commission";
      }
    }
  }
  if (!out.receiver_type) {
    if (out.transfer_method) out.receiver_type = "company";
    else if (out.sender_name) out.receiver_type = "wallet";
  }
  const driverRaw = out.driver_id;
  if (!out.sender_name && driverRaw != null && !/^\d+$/.test(String(driverRaw))) {
    out.sender_name = String(driverRaw);
  }
  return out;
}

const BROKER_WITHDRAW_CHANGE_ORDER = [
  "broker_name",
  "broker_id",
  "trip_total",
  "amount",
  "broker_commission",
];

function buildBrokerWithdrawChanges(item, lookups = null) {
  const ch = item.changes && typeof item.changes === "object" && !Array.isArray(item.changes)
    ? item.changes
    : {};
  const rows = [];
  const seen = new Set();

  const pushRow = (key, label, value, asMoney = false) => {
    if (value == null || value === "" || seen.has(key)) return;
    seen.add(key);
    const num = Number(value);
    const to = asMoney || Number.isFinite(num)
      ? `${fmtMoney(value)} ر.س`
      : fmtVal(value);
    rows.push({ label, from: "—", to });
  };

  const brokerName = ch.broker_name ?? item.broker_name ?? item.broker?.name;
  pushRow("broker_name", "الوسيط", brokerName);
  if (!brokerName) {
    pushRow(
      "broker_id",
      "الوسيط",
      formatApprovalChangeValue("broker_id", item.broker_id ?? ch.broker_id, lookups),
    );
  }

  for (const key of BROKER_WITHDRAW_CHANGE_ORDER) {
    if (key === "broker_name" || key === "broker_id") continue;
    const asMoney = key === "trip_total" || key === "amount" || key === "broker_commission";
    pushRow(key, FIELD_LABELS[key] || key, ch[key], asMoney);
  }

  for (const [key, value] of Object.entries(ch)) {
    if (seen.has(key)) continue;
    if (value == null || value === "") continue;
    const asMoney = /amount|price|commission|total/i.test(key);
    pushRow(key, FIELD_LABELS[key] || key, value, asMoney);
  }

  if (!rows.length) {
    rows.push({ label: "نوع الطلب", from: "—", to: "سحب عمولة وسيط" });
  }
  return rows;
}

function buildRefundProcessChanges(item) {
  const raw = unwrapChangesObject(item);
  const ch = raw.changes && typeof raw.changes === "object" && !Array.isArray(raw.changes)
    ? raw.changes
    : {};
  const rows = [];
  if (ch.refund_method) {
    rows.push({ label: "طريقة الاسترداد", from: "—", to: refundMethodLabel(ch.refund_method) });
  }
  if (ch.refund_amount != null && ch.refund_amount !== "") {
    rows.push({ label: "مبلغ الاسترداد", from: "—", to: `${fmtMoney(ch.refund_amount)} ر.س` });
  }
  if (ch.notes != null && String(ch.notes).trim() !== "") {
    rows.push({ label: "ملاحظات", from: "—", to: fmtVal(ch.notes) });
  }
  if (!rows.length) {
    rows.push({ label: "نوع الطلب", from: "—", to: "استرداد" });
  }
  return rows;
}

const typeOptions = ["الكل", "إسناد سائق", "تعديل رحلة", "سحب عمولة وسيط", "طلب استرداد", "طلبات الدفعات", "طلبات الركاب", "مرتجعات"];
const sortOptions = [
  { value: "newest", label: "الأحدث" },
  { value: "oldest", label: "الأقدم" },
];

function parseApprovalSortAt(raw) {
  if (raw == null || raw === "") return 0;
  const d = new Date(String(raw).replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

const isPendingRequest = (req) => req.status === "معلق" || String(req.raw?.status ?? "").toLowerCase() === "pending";

function parseOperationDays(raw) {
  if (raw == null || raw === "") return "";
  if (Array.isArray(raw)) return raw.join("، ");
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.join("، ");
      } catch {
        /* keep raw string */
      }
    }
    return trimmed;
  }
  return String(raw);
}

const typeConfig = {
  "إسناد سائق": {
    bg: "bg-indigo-50",
    icon: "text-indigo-600",
    d: "M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4",
  },
  "تعديل رحلة": {
    bg: "bg-purple-50",
    icon: "text-purple-500",
    d: "M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z",
  },
  "سحب عمولة وسيط": {
    bg: "bg-amber-50",
    icon: "text-amber-600",
    d: "M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  },
  "طلب استرداد": {
    bg: "bg-orange-50",
    icon: "text-orange-600",
    d: "M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6",
  },
  "طلبات الدفعات": {
    bg: "bg-blue-50",
    icon: "text-blue-500",
    d: "M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z",
  },
  "طلبات الركاب": {
    bg: "bg-teal-50",
    icon: "text-teal-600",
    d: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z",
  },
  مرتجعات: {
    bg: "bg-orange-50",
    icon: "text-orange-500",
    d: "M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z",
  },
};

function fmtMoney(v) {
  if (v == null || v === "") return "—";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : String(v);
}

function fmtVal(val) {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

function normalizeStatus(raw) {
  const key = String(raw ?? "pending").toLowerCase();
  return STATUS_MAP[key] || STATUS_MAP[raw] || STATUS_MAP.pending;
}

/** رقم هاتف السائق من الطلب أو من قائمة السائقين */
function resolveDriverNumber(item, lookups = null) {
  if (!item || typeof item !== "object") return "";
  const direct =
    item.driverNumber
    ?? item.driver_number
    ?? item.driverPhone
    ?? item.driver_phone
    ?? item.driver?.phone
    ?? item.driver?.phone_number
    ?? item.sender_phone
    ?? "";
  if (direct != null && String(direct).trim() !== "") return String(direct).trim();

  const driverId =
    resolveDriverIdFromEditRequest(item)
    ?? item.driver_id
    ?? item.driverId
    ?? item.driver?.id
    ?? null;
  if (driverId == null || driverId === "") return "";

  const records = lookups?.driverRecords;
  if (!(records instanceof Map)) return "";
  const d = records.get(String(driverId));
  if (!d) return "";
  const phone = d.phone ?? d.phone_number ?? "";
  return phone != null && String(phone).trim() !== "" ? String(phone).trim() : "";
}

function matchesApprovalSearch(r, q) {
  if (!q) return true;
  const qDigits = q.replace(/\D/g, "");
  const includesPhone = (value) => {
    const s = String(value ?? "");
    if (!s) return false;
    if (s.includes(q)) return true;
    if (qDigits.length >= 4) {
      const digits = s.replace(/\D/g, "");
      return digits.includes(qDigits);
    }
    return false;
  };
  const tripHit =
    String(r.tripId ?? "").includes(q)
    || String(r.raw?.trip_id ?? "").includes(q)
    || String(r.raw?.tripId ?? "").includes(q)
    || String(r.raw?.tripNumber ?? "").includes(q);
  const driverHit =
    includesPhone(r.driverNumber)
    || includesPhone(r.raw?.driver_phone)
    || includesPhone(r.raw?.driverPhone)
    || includesPhone(r.raw?.driver?.phone)
    || String(r.raw?.driver_id ?? "").includes(q)
    || String(r.raw?.driverId ?? "").includes(q);
  const employeeHit =
    String(r.submittedBy ?? "").includes(q)
    || String(r.submittedAccount ?? "").includes(q)
    || (Array.isArray(r.sales) && r.sales.some((s) => String(s?.name ?? "").includes(q)));
  return tripHit || driverHit || employeeHit;
}

function buildChanges(item, lookups = null) {
  const reqType = String(item.request_type ?? "").toLowerCase();
  if (reqType === "broker_withdraw") {
    return buildBrokerWithdrawChanges(item, lookups);
  }
  if (reqType === "refund" || reqType === "driver_refund" || reqType === "driver_refund_request") {
    return buildRefundProcessChanges(item);
  }
  return buildApprovalChanges(item, lookups);
}

function normalizeRequest(item, lookups = null) {
  const statusInfo = normalizeStatus(item.status ?? item.request_status);
  const trip = item.trip ?? {};
  const created = item.created_at ?? item.date ?? "";
  const requestType = String(item.request_type ?? "").toLowerCase();
  const isBrokerWithdraw = requestType === "broker_withdraw";
  const isDriverBalanceRefundReq =
    requestType === "driver_refund" || requestType === "driver_refund_request";
  const isRefundProcess = requestType === "refund" || isDriverBalanceRefundReq;
  const isDriverAssignment = requestType === "driver_assignment";
  const sortAt = parseApprovalSortAt(created);

  let date = "";
  let time = "";
  if (created) {
    const d = new Date(String(created).replace(" ", "T"));
    if (!Number.isNaN(d.getTime())) {
      date = d.toLocaleDateString("ar-EG");
      time = d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    } else {
      date = String(created);
    }
  }

  return {
    id: item.id,
    type: isDriverAssignment
      ? "إسناد سائق"
      : isRefundProcess
        ? "طلب استرداد"
        : isBrokerWithdraw
          ? "سحب عمولة وسيط"
          : "تعديل رحلة",
    status: statusInfo.label,
    statusColor: statusInfo.color,
    tripId: item.trip_id ?? trip.id ?? item.tripId,
    brokerId: item.broker_id ?? null,
    from: item.from ?? trip.from ?? trip.pickup_location ?? trip.origin ?? "",
    to: item.to ?? trip.to ?? trip.dropoff_location ?? trip.destination ?? "",
    driverNumber: resolveDriverNumber(item, lookups),
    submittedBy: resolveTripEditSubmitter(item, lookups),
    submittedAccount: resolveRequestSubmitterAccount(item, lookups),
    submittedFrom: resolveRequestSourceLabel(
      item.submitted_from ?? item.requested_from ?? item.user_role ?? item.source,
    ),
    date,
    time,
    sortAt,
    changes: buildChanges(item, lookups),
    raw: item,
  };
}

function normalizeRefundStatus(raw) {
  const s = String(raw ?? "بانتظار");
  if (s === "بانتظار" || s === "pending" || s === "معلق") return normalizeStatus("معلق");
  if (s === "تم القبول" || s.includes("قبول")) return normalizeStatus("موافق");
  if (s === "تم الرفض" || s.includes("رفض")) return normalizeStatus("مرفوض");
  return normalizeStatus(raw);
}

function normalizeRefund(item, lookups = null) {
  const statusInfo = normalizeRefundStatus(item.status);
  const created = item.date ?? item.created_at ?? "";
  const sortAt = parseApprovalSortAt(created);

  let date = "";
  let time = "";
  if (created) {
    const d = new Date(String(created).replace(" ", "T"));
    if (!Number.isNaN(d.getTime())) {
      date = d.toLocaleDateString("ar-EG");
      time = d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    } else {
      date = String(created);
    }
  }

  return {
    id: item.id,
    type: "مرتجعات",
    status: statusInfo.label,
    statusColor: statusInfo.color,
    tripId: item.tripId ?? item.tripNumber,
    from: item.from ?? "",
    to: item.to ?? "",
    driverName: item.driverName ?? "—",
    driverNumber: resolveDriverNumber(item, lookups) || String(item.driverNumber ?? item.driverPhone ?? ""),
    proposedAmount: item.proposedAmount,
    reason: item.reason ?? "",
    amountPaid: item.amountPaid,
    totalPrice: item.totalPrice,
    sales: item.sales ?? [],
    submittedBy: resolveRequestSubmitter(item, lookups),
    submittedAccount: resolveRequestSubmitterAccount(item, lookups),
    submittedFrom: resolveRequestSourceLabel(item.submitted_from ?? item.source),
    date,
    time,
    sortAt,
    raw: item,
  };
}

function normalizePaymentRequest(item, lookups = null) {
  const statusInfo = normalizeStatus(item.status);
  const created = item.created_at ?? "";
  const sortAt = parseApprovalSortAt(created);

  let date = "";
  let time = "";
  if (created) {
    const d = new Date(String(created).replace(" ", "T"));
    if (!Number.isNaN(d.getTime())) {
      date = d.toLocaleDateString("ar-EG");
      time = d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    } else {
      date = String(created);
    }
  }

  const senderName = item.sender_name ?? item.senderName ?? "";
  const rawDriver = item.driver_id ?? item.driver_name;
  const driverFromLookup = rawDriver != null
    ? formatApprovalChangeValue("driver_id", rawDriver, lookups)
    : "—";
  const driverLabel =
    senderName ||
    (driverFromLookup !== "—" ? driverFromLookup : null) ||
    (rawDriver != null && /^\d+$/.test(String(rawDriver)) ? `سائق #${rawDriver}` : rawDriver) ||
    "—";

  const transferImageRaw = item.transfer_image ?? item.transfer_image_url ?? "";
  const detailRows = buildPaymentDetailRows(item, lookups);

  return {
    id: item.id,
    type: "طلبات الدفعات",
    status: statusInfo.label,
    statusColor: statusInfo.color,
    title: paymentRequestTitle(item),
    tripId: item.trip_id,
    senderName: senderName || "—",
    driverName: driverLabel,
    driverNumber: resolveDriverNumber(item, lookups),
    paidAmount: item.paid_amount,
    fromAccount: item.from_account,
    toAccount: item.to_account,
    transferMethod: item.transfer_method,
    transferMethodLabel:
      PAYMENT_TRANSFER_LABELS[String(item.transfer_method ?? "").toLowerCase()] ??
      item.transfer_method,
    receiverType: item.receiver_type,
    paymentType: item.payment_type,
    tripEditRequestId: item.trip_edit_request_id,
    receiverName: item.receiver_name,
    transferImage: transferImageRaw ? normalizeMediaUrl(transferImageRaw) : "",
    paymentDate: item.payment_date,
    notes: item.notes ?? "",
    detailRows,
    submittedBy: resolvePaymentCreatedBy(item, lookups),
    submittedAccount: resolveRequestSubmitterAccount(item, lookups),
    submittedFrom: resolveRequestSourceLabel(
      item.submitted_from ?? item.requested_from ?? item.source,
    ),
    date,
    time,
    sortAt,
    raw: item,
  };
}

function normalizePassengerRequest(item, lookups = null) {
  const statusInfo = normalizeStatus(item.status ?? item.request_status);
  const created = item.created_at ?? item.date ?? "";
  const sortAt = parseApprovalSortAt(created);
  const actionRaw = String(item.request_type ?? item.action ?? item.type ?? item.operation ?? "add").toLowerCase();
  const isDelete = actionRaw.includes("delete") || actionRaw.includes("حذف") || actionRaw === "remove";

  let date = "";
  let time = "";
  if (created) {
    const d = new Date(String(created).replace(" ", "T"));
    if (!Number.isNaN(d.getTime())) {
      date = d.toLocaleDateString("ar-EG");
      time = d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    } else {
      date = String(created);
    }
  }

  const operationDays = parseOperationDays(item.operation_days);
  const genderDisplay = formatApprovalChangeValue("gender", item.gender, lookups);

  return {
    id: item.id ?? item.request_id,
    type: "طلبات الركاب",
    status: statusInfo.label,
    statusColor: statusInfo.color,
    tripId: item.trip_id ?? item.trip?.id,
    customerId: item.customer_id ?? item.customer?.id,
    passengerName: item.full_name ?? item.customer_name ?? item.customer?.name ?? "—",
    passengerPhone: item.phone ?? item.customer_phone ?? item.customer?.phone ?? "",
    requestKind: isDelete ? "حذف راكب" : "إضافة راكب",
    nationality: item.nationality,
    gender: genderDisplay !== "—" ? genderDisplay : item.gender,
    operationDays,
    departureTime: item.departure_time,
    returnTime: item.return_time,
    startLat: item.start_lat,
    startLng: item.start_lng,
    endLat: item.end_lat,
    endLng: item.end_lng,
    notes: item.notes ?? "",
    submittedBy: resolveRequestSubmitter(item, lookups),
    submittedAccount: resolveRequestSubmitterAccount(item, lookups),
    submittedFrom: resolveRequestSourceLabel(
      item.submitted_from ?? item.requested_from ?? item.source,
    ),
    date,
    time,
    sortAt,
    raw: item,
  };
}

function parseList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.value)) return data.value;
  if (Array.isArray(data?.requests)) return data.requests;
  if (Array.isArray(data?.trip_edit_requests)) return data.trip_edit_requests;
  return [];
}

function unwrapChangesObject(item) {
  const ch = (() => {
    let cur = item?.changes;
    for (let i = 0; i < 3; i += 1) {
      if (typeof cur !== "string") break;
      try {
        cur = JSON.parse(cur.trim());
      } catch {
        return item?.changes;
      }
    }
    return cur;
  })();
  if (ch && typeof ch === "object" && !Array.isArray(ch)) {
    return { ...item, changes: ch };
  }
  return item;
}

/** بعد قبول إسناد برصيد — تطبيق wallet_balance من changes (أو خصم paid_amount) */
function applyWalletBalanceAfterAssignmentApprove(raw, driverId) {
  if (!driverId) return;
  const ch = raw?.changes && typeof raw.changes === "object" && !Array.isArray(raw.changes)
    ? raw.changes
    : {};
  const receiverType = String(ch.receiver_type ?? raw?.receiver_type ?? "").toLowerCase();
  if (receiverType !== "wallet" && receiverType !== "رصيد") return;

  let nextBalance = parseWalletBalance(ch.wallet_balance ?? ch.driver_balance);
  if (!Number.isFinite(nextBalance)) {
    const paid = Number(ch.paid_amount ?? ch.amount_paid ?? 0) || 0;
    if (paid <= 0) return;
    const current = getDriverBankingData({ id: driverId })?.balance ?? 0;
    nextBalance = Number(current) - paid;
  }

  const bankingStatus =
    ch.banking_status
    ?? ch.driver_banking_status
    ?? bankingStatusFromBalance(nextBalance);

  saveDriverBankingData(String(driverId), {
    balance: nextBalance,
    bankingStatus,
  });
}

async function enrichBrokerWithdrawRequests(list) {
  const brokerIds = [
    ...new Set(
      list
        .filter((r) => String(r.request_type ?? "").toLowerCase() === "broker_withdraw" && r.broker_id != null)
        .map((r) => r.broker_id),
    ),
  ];
  if (!brokerIds.length) return list;

  const names = new Map();
  await Promise.all(
    brokerIds.map(async (bid) => {
      try {
        const b = await fetchBrokerById(bid);
        if (b?.name) names.set(String(bid), b.name);
      } catch {
        /* ignore */
      }
    }),
  );

  return list.map((item) => {
    if (String(item.request_type ?? "").toLowerCase() !== "broker_withdraw") return item;
    const name = names.get(String(item.broker_id));
    return name ? { ...item, broker_name: name } : item;
  });
}

export default function ApprovalsPage() {
  const { can } = usePermissions();
  const canApprove = can(PERMISSIONS.APPROVALS_EDIT) || can(PERMISSIONS.APPROVALS_READ);
  const [requests, setRequests] = useState([]);
  const [paymentRequests, setPaymentRequests] = useState([]);
  const [passengerRequests, setPassengerRequests] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [typeFilter, setTypeFilter] = useState("الكل");
  const [sortOrder, setSortOrder] = useState("newest");
  const { searchQuery, setSearchQuery } = useGlobalSearch();
  const [actionLoading, setActionLoading] = useState(null);
  const [refundModal, setRefundModal] = useState(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [editList, paymentsData, passengerData, refundsData, salesList, driversList, banksList, accountsList] =
        await Promise.all([
        fetchPendingTripEditRequests().catch((e) => {
          console.warn("fetchPendingTripEditRequests:", e);
          return [];
        }),
        fetchPaymentRequests({ status: "pending" }).catch((e) => {
          console.warn("fetchPaymentRequests:", e);
          return [];
        }),
        fetchPassengerRequests("pending").catch((e) => {
          console.warn("fetchPassengerRequests:", e);
          return [];
        }),
        fetchAllRefunds().catch((e) => {
          console.warn("fetchAllRefunds:", e);
          return [];
        }),
        fetchSalesList().catch((e) => {
          console.warn("fetchSalesList:", e);
          return [];
        }),
        fetchAllDrivers().catch((e) => {
          console.warn("fetchAllDrivers:", e);
          return [];
        }),
        fetchBanks().catch((e) => {
          console.warn("fetchBanks:", e);
          return [];
        }),
        fetchPlatformAccounts().catch((e) => {
          console.warn("fetchPlatformAccounts:", e);
          return [];
        }),
      ]);
      const lookups = {
        ...buildApprovalLookups({
          sales: salesList,
          drivers: driversList,
          banks: banksList,
          accounts: accountsList,
        }),
        driverRecords: (() => {
          const map = new Map();
          for (const d of driversList ?? []) {
            if (!d) continue;
            for (const key of [d.id, d.user_id, d.firebase_uid, d.uid, d.driver_id]) {
              if (key != null && key !== "") map.set(String(key), d);
            }
          }
          return map;
        })(),
      };
      const rawEditList = Array.isArray(editList) ? editList.map(unwrapChangesObject) : [];
      const enrichedEdits = rawEditList.length ? await enrichBrokerWithdrawRequests(rawEditList) : [];
      await enrichApprovalLookups(enrichedEdits, lookups);
      const paymentsRaw = Array.isArray(paymentsData) ? paymentsData : [];
      await enrichPaymentRequestLookups(paymentsRaw, lookups);
      const pendingEditRefundTripIds = new Set(
        rawEditList
          .filter(
            (r) =>
              String(r.request_type ?? "").toLowerCase() === "refund"
              && String(r.status ?? "pending").toLowerCase() === "pending",
          )
          .map((r) => String(r.trip_id ?? "")),
      );
      const editById = new Map(rawEditList.map((r) => [String(r.id), r]));
      setRequests(enrichedEdits.map((item) => normalizeRequest(item, lookups)).filter(isPendingRequest));
      setPaymentRequests(
        paymentsRaw
          .map((item) =>
            normalizePaymentRequest(enrichPaymentRequestFromEdit(item, editById), lookups),
          )
          .filter(isPendingRequest),
      );
      setPassengerRequests(
        passengerData.map((item) => normalizePassengerRequest(item, lookups)).filter(isPendingRequest),
      );
      setRefunds(
        refundsData
          .map((item) => normalizeRefund(item, lookups))
          .filter(isPendingRequest)
          .filter((r) => !pendingEditRefundTripIds.has(String(r.tripId ?? r.trip_id ?? ""))),
      );
      if (!rawEditList.length && !paymentsData.length && !passengerData.length && !refundsData.length) {
        setError("تعذر تحميل الطلبات. يرجى التحقق من اتصال الشبكة.");
      }
    } catch (err) {
      console.error("fetchAll error:", err);
      setError("حدث خطأ أثناء تحميل الطلبات. يرجى التحقق من اتصال الشبكة.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleApprove = async (id) => {
    setActionLoading(id);
    try {
      const req = requests.find((r) => String(r.id) === String(id));
      const raw = req?.raw ?? req;
      const isDriverAssignment =
        String(raw?.request_type ?? "").toLowerCase() === "driver_assignment"
        || req?.type === "إسناد سائق";
      const isRefundEdit =
        String(raw?.request_type ?? "").toLowerCase() === "refund"
        || req?.type === "طلب استرداد";
      let driverId = resolveDriverIdFromEditRequest(raw);
      const tripId = req?.tripId ?? raw?.trip_id;
      if (!driverId && tripId && !isRefundEdit) {
        driverId = await resolveDriverIdForTrip(tripId, raw);
      }
      if (isDriverAssignment && !driverId) {
        alert("لا يمكن الموافقة — معرّف السائق غير متوفر في طلب الإسناد");
        return;
      }
      await approveTripEditRequest(id, { driver_id: driverId, editRequestRow: raw });
      if (isDriverAssignment && tripId) {
        applyWalletBalanceAfterAssignmentApprove(raw, driverId);
        dispatchTripDriverAssigned({
          tripId,
          driverId,
        });
      } else {
        window.dispatchEvent(
          new CustomEvent("trips-list-refresh", { detail: { afterAssign: true } }),
        );
      }
      setRequests((prev) => prev.filter((r) => String(r.id) !== String(id)));
      window.dispatchEvent(new CustomEvent("drivers-list-refresh"));
      fetchAll();
    } catch (err) {
      console.error("handleApprove error:", err);
      alert(err.message || "حدث خطأ أثناء الموافقة على الطلب");
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (id) => {
    setActionLoading(id);
    try {
      await rejectTripEditRequest(id);
      setRequests((prev) => prev.filter((r) => String(r.id) !== String(id)));
      window.dispatchEvent(new CustomEvent("trips-list-refresh"));
      fetchAll();
    } catch (err) {
      console.error("handleReject error:", err);
      alert(err.message || "حدث خطأ أثناء رفض الطلب");
    } finally {
      setActionLoading(null);
    }
  };

  const handleApprovePayment = async (id) => {
    const key = `payment-${id}`;
    setActionLoading(key);
    try {
      const req = paymentRequests.find((r) => String(r.id) === String(id));
      const raw = req?.raw ?? req;
      const tripId = req?.tripId ?? raw?.trip_id;
      if (!tripId) {
        alert("معرّف الرحلة غير متوفر في طلب الدفعة");
        return;
      }
      const driverId = await resolveDriverIdForTrip(tripId, raw);
      if (!driverId) {
        alert("لا يوجد سائق مسند لهذه الرحلة — لا يمكن إتمام الموافقة");
        return;
      }
      await approvePaymentRequest(id, { driver_id: driverId });
      window.dispatchEvent(new CustomEvent("trips-list-refresh"));
      fetchAll();
    } catch (err) {
      console.error("handleApprovePayment error:", err);
      alert(err.message || "حدث خطأ أثناء الموافقة على طلب الدفعة");
    } finally {
      setActionLoading(null);
    }
  };

  const handleRejectPayment = async (id) => {
    const key = `payment-${id}`;
    setActionLoading(key);
    try {
      await rejectPaymentRequest(id);
      fetchAll();
    } catch (err) {
      console.error("handleRejectPayment error:", err);
      alert(err.message || "حدث خطأ أثناء رفض طلب الدفعة");
    } finally {
      setActionLoading(null);
    }
  };

  const handleApprovePassenger = async (id) => {
    const key = `passenger-${id}`;
    setActionLoading(key);
    try {
      await passengerRequestAction(id, "approved");
      fetchAll();
    } catch (err) {
      console.error("handleApprovePassenger error:", err);
      alert(err.message || "حدث خطأ أثناء الموافقة على طلب الراكب");
    } finally {
      setActionLoading(null);
    }
  };

  const handleRejectPassenger = async (id) => {
    const key = `passenger-${id}`;
    setActionLoading(key);
    try {
      await passengerRequestAction(id, "rejected");
      fetchAll();
    } catch (err) {
      console.error("handleRejectPassenger error:", err);
      alert(err.message || "حدث خطأ أثناء رفض طلب الراكب");
    } finally {
      setActionLoading(null);
    }
  };

  const allItems = [...requests, ...paymentRequests, ...passengerRequests, ...refunds];

  const filtered = allItems
    .filter((r) => {
      const matchType = typeFilter === "الكل" || r.type === typeFilter;
      const matchSearch = matchesApprovalSearch(r, searchQuery.trim());
      return matchType && matchSearch;
    })
    .sort((a, b) => {
      const aAt = Number(a.sortAt) || 0;
      const bAt = Number(b.sortAt) || 0;
      if (aAt !== bAt) {
        return sortOrder === "oldest" ? aAt - bAt : bAt - aAt;
      }
      const aId = Number(a.id) || 0;
      const bId = Number(b.id) || 0;
      return sortOrder === "oldest" ? aId - bId : bId - aId;
    });

  const renderEditRequest = (req) => {
    const config = typeConfig[req.type] || typeConfig["تعديل رحلة"];
    const changesTitle = req.type === "سحب عمولة وسيط"
      ? "تفاصيل طلب السحب"
      : req.type === "طلب استرداد"
        ? "تفاصيل طلب الاسترداد"
        : "التغييرات المطلوبة";
    const isBrokerWithdraw = req.type === "سحب عمولة وسيط";
    const isInfoOnlyChanges = isBrokerWithdraw || req.type === "طلب استرداد";
    const isAssignPaymentLayout =
      (req.type === "إسناد سائق" || req.type === "تعديل رحلة")
      && isTripAssignDriverEdit(req.raw);
    const displayValue = (ch) => (ch.to !== "—" ? ch.to : ch.from);

    return (
      <div key={`edit-${req.id}`} className="border border-gray-100 rounded-xl p-4 space-y-3 hover:bg-gray-50/40 transition-colors">
        <div className="flex items-center justify-end gap-2">
          <span className="text-xs text-gray-400 font-mono">{req.id}#</span>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${req.statusColor}`}>{req.status}</span>
          <span className="text-sm font-semibold text-gray-700">{req.type}</span>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${config.bg}`}>
            <svg className={`w-4 h-4 ${config.icon}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={config.d} />
            </svg>
          </div>
        </div>

        <div className="text-right space-y-1">
          {req.tripId && (
            <p className={`${isAssignPaymentLayout ? "text-base font-bold text-gray-900" : "text-sm font-bold text-gray-800"}`}>
              رحلة #{req.tripId}
              {isBrokerWithdraw && req.brokerId != null && (
                <span className="text-xs font-normal text-gray-500 mr-2">• وسيط #{req.brokerId}</span>
              )}
              {!isAssignPaymentLayout && (req.from || req.to) && (
                <>
                  {" "}
                  {req.from}
                  {req.from && req.to && <span className="text-gray-400 mx-1">→</span>}
                  {req.to}
                </>
              )}
            </p>
          )}
          {isAssignPaymentLayout ? (
            <RequestSubmitterLine
              name={req.submittedBy}
              account={req.submittedAccount}
              source={req.submittedFrom}
            />
          ) : (
            <RequestSubmitterLine
              name={req.submittedBy}
              account={req.submittedAccount}
              source={req.submittedFrom}
              className="text-xs text-gray-500 text-right mt-1"
            />
          )}
          {(req.date || req.time) && (
            <p className={`text-right ${isAssignPaymentLayout ? "text-sm text-gray-600" : "text-xs text-gray-400 mt-1"}`}>
              {isAssignPaymentLayout ? (
                <>
                  <span className="text-gray-500">تاريخ الطلب : </span>
                  <span className="tabular-nums" dir="ltr">
                    {[req.date, req.time].filter(Boolean).join(" — ")}
                  </span>
                </>
              ) : (
                <span>{req.date}{req.time && ` • ${req.time}`}</span>
              )}
            </p>
          )}
        </div>

        <div className={`bg-gray-50 rounded-xl text-right ${isAssignPaymentLayout ? "p-4 space-y-1.5" : "p-3 space-y-1.5"}`}>
          {!isAssignPaymentLayout && (
            <p className="text-xs font-semibold text-gray-500 mb-2">{changesTitle}</p>
          )}
          {req.changes.length > 0 ? (
            isAssignPaymentLayout ? (
              <>
                {req.changes.map((ch, ci) => {
                  const value = displayValue(ch);
                  if (!value || value === "—") return null;
                  if (!ch.label || /^[a-z][a-z0-9_]*$/i.test(String(ch.label))) return null;
                  const highlight = ch.label === "المبلغ المدفوع";
                  const isImage =
                    ch.isImage
                    || ch.label === "صورة التحويل"
                    || ch.fieldKey === "transfer_image"
                    || ch.fieldKey === "transfer_image_url";
                  return (
                    <PaymentDetailLine
                      key={`${ch.label}-${ci}`}
                      label={ch.label}
                      value={value}
                      highlight={highlight}
                      isImage={isImage}
                    />
                  );
                })}
              </>
            ) : (
              req.changes.map((ch, ci) => (
                <p key={ci} className="text-xs text-gray-800">
                  {isInfoOnlyChanges ? (
                    <>
                      <span className="text-gray-500">{ch.label} : </span>
                      <span className="font-medium">{ch.to}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-gray-500">{ch.label} : </span>
                      <span className="text-red-400 line-through">{ch.from}</span>
                      <span className="text-gray-400 mx-1">←</span>
                      <span className="text-green-600 font-medium">{ch.to}</span>
                    </>
                  )}
                </p>
              ))
            )
          ) : (
            <p className="text-xs text-gray-400 text-right">لا توجد تفاصيل تغيير متاحة</p>
          )}
        </div>

        {req.status === "معلق" && canApprove && (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              disabled={actionLoading === req.id}
              onClick={() => handleReject(req.id)}
              className="flex items-center justify-center gap-2 bg-red-500 hover:bg-red-600 text-white text-sm font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
            >
              {actionLoading === req.id ? "جارٍ الرفض..." : "رفض الطلب"}
            </button>
            <button
              disabled={actionLoading === req.id}
              onClick={() => handleApprove(req.id)}
              className="flex items-center justify-center gap-2 bg-green-500 hover:bg-green-600 text-white text-sm font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
            >
              {actionLoading === req.id ? "جارٍ الموافقة..." : "الموافقة على الطلب"}
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderPaymentRequest = (req) => {
    const config = typeConfig["طلبات الدفعات"];
    const loadingKey = `payment-${req.id}`;
    const isLoading = actionLoading === loadingKey;

    return (
      <div key={`payment-${req.id}`} className="border border-gray-100 rounded-xl p-4 space-y-3 hover:bg-gray-50/40 transition-colors">
        <div className="flex items-center justify-end gap-2">
          <span className="text-xs text-gray-400 font-mono">{req.id}#</span>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${req.statusColor}`}>{req.status}</span>
          <span className="text-sm font-semibold text-gray-700">{req.title ?? "طلب دفعة جديدة"}</span>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${config.bg}`}>
            <svg className={`w-4 h-4 ${config.icon}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={config.d} />
            </svg>
          </div>
        </div>

        <div className="text-right space-y-1">
          <p className="text-base font-bold text-gray-900">رحلة #{req.tripId}</p>
          <RequestSubmitterLine
            name={req.submittedBy}
            account={req.submittedAccount}
            source={req.submittedFrom}
          />
          <PaymentDetailLine label="اسم المرسل" value={req.senderName !== "—" ? req.senderName : null} />
          {(req.date || req.time) && (
            <p className="text-sm text-gray-600 text-right">
              <span className="text-gray-500">تاريخ الطلب : </span>
              <span className="tabular-nums" dir="ltr">
                {[req.date, req.time].filter(Boolean).join(" — ")}
              </span>
            </p>
          )}
        </div>

        <div className="bg-gray-50 rounded-xl p-4 space-y-1.5 text-right">
          <PaymentDetailLine
            label="المبلغ المدفوع"
            value={`${fmtMoney(req.paidAmount)} ر.س`}
            highlight
          />
          {(req.detailRows?.length ? req.detailRows : [
            { label: "طريقة التحويل", value: req.transferMethodLabel || req.transferMethod },
            { label: "من حساب", value: req.fromAccount },
            { label: "إلى حساب", value: req.toAccount },
            { label: "تاريخ الدفع", value: req.paymentDate },
          ])
            .filter((row) => row.label !== "من قام بتسجيل الدفعة" && row.label !== "من وافق على الدفعة")
            .map((row) =>
            row.value ? (
              <PaymentDetailLine key={row.label} label={row.label} value={row.value} />
            ) : null,
          )}
          {req.notes ? (
            <PaymentDetailLine label="ملاحظات" value={req.notes} />
          ) : null}
          {req.transferImage ? (
            <div className="pt-3 mt-2 border-t border-gray-200 text-right">
              <p className="text-sm text-gray-500 mb-2">صورة إثبات التحويل :</p>
              <a
                href={req.transferImage}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block"
              >
                <img
                  src={req.transferImage}
                  alt="إثبات التحويل"
                  className="max-h-36 rounded-lg border border-gray-200 object-contain bg-white"
                />
              </a>
            </div>
          ) : null}
        </div>

        {req.status === "معلق" && canApprove && (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              disabled={isLoading}
              onClick={() => handleRejectPayment(req.id)}
              className="flex items-center justify-center gap-2 bg-red-500 hover:bg-red-600 text-white text-sm font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
            >
              {isLoading ? "جارٍ الرفض..." : "رفض الطلب"}
            </button>
            <button
              disabled={isLoading}
              onClick={() => handleApprovePayment(req.id)}
              className="flex items-center justify-center gap-2 bg-green-500 hover:bg-green-600 text-white text-sm font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
            >
              {isLoading ? "جارٍ الموافقة..." : "الموافقة على الطلب"}
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderPassengerRequest = (req) => {
    const config = typeConfig["طلبات الركاب"];
    const actionKey = `passenger-${req.id}`;
    const coords =
      req.startLat != null && req.startLng != null
        ? `${req.startLat}, ${req.startLng}`
        : null;
    const endCoords =
      req.endLat != null && req.endLng != null
        ? `${req.endLat}, ${req.endLng}`
        : null;

    return (
      <div key={`passenger-${req.id}`} className="border border-gray-100 rounded-xl p-4 space-y-3 hover:bg-gray-50/40 transition-colors">
        <div className="flex items-center justify-end gap-2">
          <span className="text-xs text-gray-400 font-mono">{req.id}#</span>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${req.statusColor}`}>{req.status}</span>
          <span className="text-sm font-semibold text-gray-700">{req.requestKind}</span>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${config.bg}`}>
            <svg className={`w-4 h-4 ${config.icon}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={config.d} />
            </svg>
          </div>
        </div>

        <div className="text-right space-y-1">
          <p className="text-sm font-bold text-gray-800">
            رحلة #{req.tripId} — {req.passengerName}
          </p>
          <RequestSubmitterLine
            name={req.submittedBy}
            account={req.submittedAccount}
            source={req.submittedFrom}
            className="text-xs text-gray-500 text-right"
          />
          <div className="flex items-center justify-end gap-2 mt-1 text-xs text-gray-400 flex-wrap">
            {req.passengerPhone && <span dir="ltr">{req.passengerPhone}</span>}
            {(req.date || req.time) && (
              <>
                {req.passengerPhone && <span className="text-gray-300">•</span>}
                <span>{req.date}{req.time && ` • ${req.time}`}</span>
              </>
            )}
          </div>
        </div>

        <div className="bg-gray-50 rounded-xl p-3 space-y-1.5 text-xs text-right">
          {req.nationality && (
            <div className="flex justify-between gap-2"><span className="text-gray-800">{req.nationality}</span><span className="text-gray-500">الجنسية</span></div>
          )}
          {req.gender && (
            <div className="flex justify-between gap-2"><span className="text-gray-800">{req.gender}</span><span className="text-gray-500">الجنس</span></div>
          )}
          {req.operationDays && (
            <div className="flex justify-between gap-2"><span className="text-gray-800">{req.operationDays}</span><span className="text-gray-500">أيام التشغيل</span></div>
          )}
          {(req.departureTime || req.returnTime) && (
            <div className="flex justify-between gap-2">
              <span className="text-gray-800" dir="ltr">{req.departureTime ?? "—"} → {req.returnTime ?? "—"}</span>
              <span className="text-gray-500">الأوقات</span>
            </div>
          )}
          {coords && (
            <div className="flex justify-between gap-2"><span className="text-gray-800" dir="ltr">{coords}</span><span className="text-gray-500">انطلاق</span></div>
          )}
          {endCoords && (
            <div className="flex justify-between gap-2"><span className="text-gray-800" dir="ltr">{endCoords}</span><span className="text-gray-500">وصول</span></div>
          )}
          {req.notes && (
            <div className="pt-2 border-t border-gray-200">
              <p className="text-gray-500 mb-1">ملاحظات</p>
              <p className="text-gray-700 leading-relaxed">{req.notes}</p>
            </div>
          )}
        </div>

        {req.status === "معلق" && canApprove && (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={actionLoading === actionKey}
              onClick={() => handleRejectPassenger(req.id)}
              className="flex items-center justify-center gap-2 bg-red-500 hover:bg-red-600 text-white text-sm font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
            >
              {actionLoading === actionKey ? "جارٍ الرفض..." : "رفض الطلب"}
            </button>
            <button
              type="button"
              disabled={actionLoading === actionKey}
              onClick={() => handleApprovePassenger(req.id)}
              className="flex items-center justify-center gap-2 bg-green-500 hover:bg-green-600 text-white text-sm font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
            >
              {actionLoading === actionKey ? "جارٍ الموافقة..." : "الموافقة على الطلب"}
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderRefund = (req) => {
    const config = typeConfig.مرتجعات;
    const salesNames = (req.sales ?? []).map((s) => s.name).filter(Boolean).join("، ");
    return (
      <div key={`refund-${req.id}`} className="border border-gray-100 rounded-xl p-4 space-y-3 hover:bg-gray-50/40 transition-colors">
        <div className="flex items-center justify-end gap-2">
          <span className="text-xs text-gray-400 font-mono">{req.id}#</span>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${req.statusColor}`}>{req.status}</span>
          <span className="text-sm font-semibold text-gray-700">طلب استرداد</span>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${config.bg}`}>
            <svg className={`w-4 h-4 ${config.icon}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={config.d} />
            </svg>
          </div>
        </div>

        <div className="text-right space-y-1">
          <p className="text-sm font-bold text-gray-800">
            رحلة #{req.tripId}
            {(req.from || req.to) && (
              <>
                {" "}
                {req.from}
                {req.from && req.to && <span className="text-gray-400 mx-1">→</span>}
                {req.to}
              </>
            )}
          </p>
          <RequestSubmitterLine
            name={req.submittedBy}
            account={req.submittedAccount}
            source={req.submittedFrom}
            className="text-xs text-gray-500 text-right"
          />
          <div className="flex items-center justify-end gap-2 mt-1 text-xs text-gray-400 flex-wrap">
            <span>السائق: {req.driverName} ({req.driverNumber})</span>
            {(req.date || req.time) && (
              <>
                <span className="text-gray-300">•</span>
                <span>{req.date}{req.time && ` • ${req.time}`}</span>
              </>
            )}
          </div>
        </div>

        <div className="bg-gray-50 rounded-xl p-3 space-y-1.5 text-xs text-right">
          <div className="flex justify-between gap-2"><span className="text-gray-800">{fmtMoney(req.proposedAmount)} ر.س</span><span className="text-gray-500">المبلغ المقترح</span></div>
          <div className="flex justify-between gap-2"><span className="text-gray-800">{fmtMoney(req.amountPaid)} ر.س</span><span className="text-gray-500">المبلغ المدفوع</span></div>
          <div className="flex justify-between gap-2"><span className="text-gray-800">{fmtMoney(req.totalPrice)} ر.س</span><span className="text-gray-500">إجمالي الرحلة</span></div>
          {salesNames && <div className="flex justify-between gap-2"><span className="text-gray-800">{salesNames}</span><span className="text-gray-500">المبيعات</span></div>}
          <div className="pt-2 border-t border-gray-200">
            <p className="text-gray-500 mb-1">سبب الاسترداد</p>
            <p className="text-gray-700 leading-relaxed">{req.reason || "—"}</p>
          </div>
        </div>

        {req.status === "معلق" && canApprove && (
          <button
            type="button"
            onClick={() => setRefundModal(req.raw)}
            className="w-full flex items-center justify-center gap-2 bg-[#c9a84c] hover:bg-[#b8973d] text-white text-sm font-medium py-2.5 rounded-xl transition-colors"
          >
            معالجة طلب الاسترداد
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="w-full space-y-5 pb-8" dir="rtl">

      <div className="bg-white rounded-2xl shadow-sm px-5 py-4">
        <h1 className="text-2xl font-semibold text-[#c9a84c] text-right">مركز الموافقات</h1>
        <p className="text-xs text-gray-400 mt-0.5 text-right">
          الطلبات المعلقة فقط — تختفي تلقائياً بعد الموافقة أو الرفض
        </p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm p-5 space-y-4">

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500 text-right">نوع الطلب</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 text-gray-600 text-right"
            >
              {typeOptions.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500 text-right">الترتيب</label>
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 text-gray-600 text-right"
            >
              {sortOptions.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500 text-right">بحث</label>
            <div className="flex items-center gap-2 border border-gray-200 rounded-lg px-3 py-2">
              <svg className="w-4 h-4 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث برقم الرحلة أو رقم السواق أو اسم الموظف..."
                className="bg-transparent text-sm outline-none w-full placeholder-gray-300 text-right"
                dir="rtl"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center items-center py-20">
            <div className="w-10 h-10 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div className="text-center py-10 space-y-3 bg-[#faf7f0] rounded-xl border border-gray-100">
            <p className="text-sm text-red-500">{error}</p>
            <button onClick={fetchAll} className="px-4 py-2 bg-[#c9a84c] hover:bg-[#b8973d] text-white text-xs font-medium rounded-xl transition-colors">
              إعادة المحاولة
            </button>
          </div>
        ) : (
          <div className="space-y-4 pt-1">
            {filtered.map((req) => {
              if (req.type === "مرتجعات") return renderRefund(req);
              if (req.type === "طلبات الدفعات") return renderPaymentRequest(req);
              if (req.type === "طلبات الركاب") return renderPassengerRequest(req);
              return renderEditRequest(req);
            })}

            {filtered.length === 0 && (
              <p className="text-center text-gray-400 text-sm py-8">لا توجد طلبات</p>
            )}
          </div>
        )}
      </div>

      <RefundHandleModal
        isOpen={!!refundModal}
        onClose={() => setRefundModal(null)}
        refund={refundModal}
        onSuccess={fetchAll}
      />
    </div>
  );
}
