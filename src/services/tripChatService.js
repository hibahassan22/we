import { getIdToken, getSession } from "./authService.js";
import { mapChatUserAliases } from "../lib/tripChatUserId.js";
import { getDriverChatUserId, fetchAllDrivers } from "./driverSaleChatService.js";
import { normalizeMediaUrl } from "../lib/driverMedia.js";
import { resolveChatMessageType } from "../lib/chatMessageType.js";
import { normalizeChatMessage } from "../lib/chatRealtime.js";
import { collectStaffChatIds, stripChatUserPrefix } from "../lib/chatIdentity.js";
import { logTripChat, normalizeTripId } from "../lib/tripChatDebug.js";
import {
  isAudioFile,
  prepareAudioFileForUpload,
  audioUploadFileName,
} from "../lib/chatAudioUpload.js";

const API_BASE = "/api";

async function tripChatAuthHeaders(json = false) {
  const session = getSession();
  const token = session?.token ?? session?.sale?.token ?? session?.sale?.api_token ?? await getIdToken();
  const headers = {
    Accept: "application/json",
    "X-Requested-With": "XMLHttpRequest",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

function tripChatFetchInit(extra = {}) {
  return { credentials: "same-origin", ...extra };
}

function formatApiError(json, status) {
  const errors = json?.errors;
  if (errors && typeof errors === "object") {
    const lines = Object.entries(errors).flatMap(([field, val]) => {
      const msgs = Array.isArray(val) ? val : [val];
      return msgs.filter(Boolean).map((m) => `${field}: ${m}`);
    });
    if (lines.length) return lines.join(" — ");
  }
  return json?.message ?? json?.error ?? `خطأ ${status}`;
}

async function parseJsonResponse(res) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    let msg = formatApiError(json, res.status);
    if (res.status === 500 && /trip-chat\/list/.test(res.url)) {
      msg += " — قد يكون خطأ من السيرفر (راجع Laravel logs لـ trip-chat)";
    }
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return json;
}

/** تصغير الصورة قبل الرفع */
async function compressImageFile(file, { maxSide = 1280, quality = 0.75 } = {}) {
  if (!file?.type?.startsWith("image/")) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", quality);
    });
    if (!blob) return file;
    const name = String(file.name || "image.jpg").replace(/\.\w+$/, ".jpg");
    return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

function isAudioAttachmentUrl(url) {
  const s = String(url ?? "").toLowerCase();
  if (!s) return false;
  if (s.startsWith("data:audio/")) return true;
  if (/\.(webm|ogg|mp3|m4a|wav|aac|opus|mpeg|mpga|mp4a|3gp|3gpp|amr|flac|caf|wma)(\?|$)/i.test(s)) return true;
  if (s.includes("/trip_chat/") || s.includes("/chat/")) {
    return !/\.(jpg|jpeg|png|gif|webp|bmp)(\?|$)/i.test(s) && !s.startsWith("data:image/");
  }
  return false;
}

function isImageAttachmentUrl(url) {
  const s = String(url ?? "").toLowerCase();
  if (!s) return false;
  if (s.startsWith("data:image/")) return true;
  if (/\.(jpg|jpeg|png|gif|webp|bmp)(\?|$)/i.test(s)) return true;
  if (isAudioAttachmentUrl(s)) return false;
  if (s.includes("/storage/") && !s.includes("/trip_chat/")) return true;
  return false;
}

const AUDIO_MARK = "AUDIO:";

function audioMarkRegex() {
  return /AUDIO:((?:https?:\/\/|data:audio\/)[^\s"'<>]+)/gi;
}

/** يستخرج أي روابط http من الرسالة */
export function extractInlineMediaUrls(message) {
  const text = String(message ?? "");
  if (!text) return [];
  const found = [];
  const re = /https?:\/\/[^\s"'<>]+/gi;
  const matches = text.match(re) || [];
  matches.forEach((m) => {
    const cleaned = m.replace(/[),.;]+$/, "").trim();
    if (cleaned && !found.includes(cleaned)) found.push(cleaned);
  });
  return found;
}

/** روابط صوت معلَّمة صراحة في النص (http أو data:) */
export function extractMarkedAudioUrls(message) {
  const text = String(message ?? "");
  const found = [];
  const re = audioMarkRegex();
  let match;
  while ((match = re.exec(text)) !== null) {
    const cleaned = match[1].replace(/[),.;]+$/, "").trim();
    if (cleaned && !found.includes(cleaned)) found.push(cleaned);
  }
  return found;
}

/** @deprecated استخدم extractInlineMediaUrls */
export function extractInlineImageUrls(message) {
  return extractInlineMediaUrls(message).filter((u) => isImageAttachmentUrl(u));
}

/** نص الرسالة للعرض — يخفي الروابط وplaceholder المرفقات */
export function tripChatDisplayText(message) {
  let raw = String(message ?? "").replace(/\u200b/g, "").trim();
  if (!raw) return "";
  if (/^📷\s*صورة$/.test(raw) || /^صورة$/.test(raw) || /^تسجيل صوت$/.test(raw) || /^مرفق$/.test(raw)) {
    return "";
  }
  if (/^audio$/i.test(raw)) return "";
  raw = raw.replace(audioMarkRegex(), " ");
  extractInlineMediaUrls(raw).forEach((url) => {
    raw = raw.split(url).join(" ");
  });
  return raw.replace(/\s+/g, " ").trim();
}

/** معاينة مختصرة للقائمة (نص أو كائن last_message من الـ API) */
export function tripChatPreviewText(message) {
  if (message && typeof message === "object" && !Array.isArray(message)) {
    const type = String(message.type ?? "").toLowerCase();
    if (type === "audio") return "🎙️ تسجيل صوت";
    if (type === "image") return "📷 صورة";
    if (type === "payment") {
      const amt = tripChatPaymentAmount(message);
      const hasLink = Boolean(tripChatPaymentLink(message));
      if (amt != null) return `💳 رابط دفع — ${amt}`;
      if (hasLink) return "💳 رابط بوابة دفع";
      return "💳 طلب دفع";
    }
    if (type === "url") {
      if (tripMessageImages(message).length) return "📷 صورة";
      if (tripMessageAudios(message).length) return "🎙️ تسجيل صوت";
      const t = tripChatDisplayText(message.message);
      return t ? (t.length > 50 ? `${t.slice(0, 50)}…` : t) : "🔗 رابط";
    }
    if (tripMessageAudios(message).length) return "🎙️ تسجيل صوت";
    if (tripMessageImages(message).length) return "📷 صورة";
    return tripChatPreviewText(message.message ?? "");
  }

  const text = tripChatDisplayText(message);
  if (text) return text.length > 50 ? `${text.slice(0, 50)}…` : text;
  if (extractMarkedAudioUrls(message).length || extractInlineMediaUrls(message).some((u) => isAudioAttachmentUrl(u))) {
    return "🎙️ تسجيل صوت";
  }
  if (extractInlineMediaUrls(message).length > 0) return "📷 صورة";
  if (/تسجيل صوت/.test(String(message ?? ""))) return "🎙️ تسجيل صوت";
  if (/^📷/.test(String(message ?? "").trim()) || /صورة/.test(String(message ?? ""))) return "📷 صورة";
  return "";
}

/** كل روابط المرفقات من الرسالة */
export function tripMessageFiles(m) {
  const fromField = [];
  const raw = m?.attachments ?? m?.attachment ?? m?.files ?? m?.images ?? m?.media;
  if (Array.isArray(raw)) {
    raw.forEach((item) => {
      if (typeof item === "string" && item) fromField.push(normalizeMediaUrl(item));
      else if (item && typeof item === "object") {
        const u = item.url ?? item.path ?? item.src ?? "";
        if (u) fromField.push(normalizeMediaUrl(u));
      }
    });
  } else if (typeof raw === "string" && raw.trim()) {
    fromField.push(normalizeMediaUrl(raw.trim()));
  }
  const inline = extractInlineMediaUrls(m?.message).map((u) => normalizeMediaUrl(u));
  return [...new Set([...fromField, ...inline].filter(Boolean))];
}

/** صور فقط */
export function tripMessageImages(m) {
  const markedAudio = new Set(extractMarkedAudioUrls(m?.message).map((u) => normalizeMediaUrl(u)));
  const voiceHint = /AUDIO:|تسجيل صوت/i.test(String(m?.message ?? ""))
    || String(m?.type ?? "").toLowerCase() === "audio";
  return tripMessageFiles(m).filter((url) => {
    if (markedAudio.has(url)) return false;
    if (voiceHint && !/\.(jpg|jpeg|png|gif|webp|bmp)(\?|$)/i.test(url) && !String(url).startsWith("data:image/")) {
      return false;
    }
    return isImageAttachmentUrl(url);
  });
}

/** تسجيلات صوت فقط */
export function tripMessageAudios(m) {
  const marked = extractMarkedAudioUrls(m?.message).map((u) => normalizeMediaUrl(u));
  const files = tripMessageFiles(m);
  const fromExt = files.filter((url) => isAudioAttachmentUrl(url));
  const voiceHint = /AUDIO:|تسجيل صوت/i.test(String(m?.message ?? ""))
    || String(m?.type ?? "").toLowerCase() === "audio";
  const inferred = voiceHint
    ? files.filter((url) => !isImageAttachmentUrl(url))
    : [];
  // أي مرفق تحت trip_chat أو بامتداد صوت
  const fromTripChat = files.filter((url) => {
    const s = String(url).toLowerCase();
    return s.includes("/trip_chat/") && !isImageAttachmentUrl(url);
  });
  return [...new Set([...marked, ...fromExt, ...inferred, ...fromTripChat].filter(Boolean))];
}

/** يحوّل عنصر GET /api/trip-chat/list إلى نموذج القائمة الحالي */
export function normalizeTripChatListRow(item) {
  const tripId = normalizeTripId(item.trip_id ?? item.tripId ?? "");
  const lastRaw = item.last_message ?? item.lastMessage ?? item.message ?? null;
  const lastMessage = typeof lastRaw === "object" && lastRaw !== null
    ? lastRaw
    : { message: String(lastRaw ?? ""), type: "message" };

  const createdAt = lastMessage.created_at ?? lastMessage.createdAt
    ?? item.last_message_at ?? item.created_at ?? item.createdAt ?? null;

  const messageCount = Number(item.messages_count ?? item.message_count ?? 0) || 0;
  const conversationsCountRaw = item.conversations_count ?? item.chats_count ?? item.conversationsCount;
  const conversationsCount = conversationsCountRaw != null && conversationsCountRaw !== ""
    ? Number(conversationsCountRaw) || 0
    : null;

  const unreadCount = Number(item.unread_count ?? item.unreadCount ?? 0) || 0;

  return {
    tripId,
    senderId: String(lastMessage.sender_id ?? lastMessage.senderId ?? item.sender_id ?? item.senderId ?? ""),
    receiverId: String(lastMessage.receiver_id ?? lastMessage.receiverId ?? item.receiver_id ?? item.receiverId ?? ""),
    senderName: lastMessage.sender_name ?? lastMessage.senderName ?? item.sender_name ?? item.senderName ?? "",
    lastMessage,
    createdAt,
    time: item.time ?? "",
    messageCount,
    conversationsCount,
    unreadCount,
    trip: item.trip ?? null,
  };
}

/** تحديث القائمة عند وصول رسالة Pusher (trip.message.sent) */
export function upsertTripChatListFromMessage(rows, incoming, {
  myId = "",
  activeTripId = null,
} = {}) {
  const msg = normalizeChatMessage(incoming);
  if (!msg) return Array.isArray(rows) ? rows : [];
  const tripId = String(msg.trip_id ?? "");
  if (!tripId) return Array.isArray(rows) ? rows : [];

  const list = [...(Array.isArray(rows) ? rows : [])];
  const idx = list.findIndex((r) => String(r.tripId) === tripId);
  const fromMe = myId && String(msg.sender_id) === String(myId);
  const bumpUnread = activeTripId != null && String(activeTripId) !== tripId && !fromMe;

  if (idx >= 0) {
    const prev = list[idx];
    const next = {
      ...prev,
      lastMessage: msg,
      createdAt: msg.created_at ?? prev.createdAt,
      senderId: String(msg.sender_id ?? prev.senderId ?? ""),
      receiverId: String(msg.receiver_id ?? prev.receiverId ?? ""),
      unreadCount: bumpUnread ? (Number(prev.unreadCount) || 0) + 1 : prev.unreadCount,
    };
    list.splice(idx, 1);
    list.unshift(next);
    return list;
  }

  const row = normalizeTripChatListRow({
    trip_id: tripId,
    messages_count: 1,
    last_message: msg,
    unread_count: bumpUnread ? 1 : 0,
  });
  return [row, ...list];
}

/** يستخرج رسائل الرحلة من جسم الاستجابة (messages أو data) */
export function parseTripChatMessagesResponse(json, tripId) {
  const expectedTripId = normalizeTripId(tripId);
  const raw = json?.messages ?? json?.data?.messages ?? json?.data ?? [];
  const list = Array.isArray(raw) ? raw : [];
  if (!expectedTripId) return list;
  return list.filter((m) => {
    const tid = m?.trip_id ?? m?.tripId;
    if (tid == null || tid === "") return true;
    return String(tid) === expectedTripId;
  });
}

/** GET /api/trip-chat/list */
export async function fetchTripChatsList(signal, { skipEnrich = false } = {}) {
  const url = `${API_BASE}/trip-chat/list`;
  logTripChat("list.request", { url, method: "GET" });
  const res = await fetch(url, tripChatFetchInit({
    headers: await tripChatAuthHeaders(),
    signal,
  }));
  const json = await parseJsonResponse(res);
  const list = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
  logTripChat("list.response", {
    status: res.status,
    ok: res.ok,
    rowCount: list.length,
    sample: list.slice(0, 3).map((row) => ({
      trip_id: row.trip_id ?? row.tripId,
      messages_count: row.messages_count,
      last_message_id: row.last_message?.id,
    })),
  });

  const rows = list
    .map(normalizeTripChatListRow)
    .filter((row) => row.tripId)
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  if (!skipEnrich) {
    await enrichTripChatListConversationCounts(rows, signal);
  }
  return rows;
}

export async function enrichTripChatListConversationCounts(rows, signal) {
  const targets = rows.filter((r) => r.conversationsCount == null);
  if (!targets.length) return rows;

  let drivers = [];
  try {
    drivers = await fetchAllDrivers(signal);
  } catch {
    drivers = [];
  }

  const CONCURRENCY = 6;
  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    const chunk = targets.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (row) => {
        try {
          const messages = await fetchTripChatMessages(row.tripId, signal);
          const threads = enrichConversationThreads(
            buildTripConversationThreads(messages, drivers, {
              tripId: row.tripId,
              tripDriver: row.trip?.driver,
            }),
            { trip: row.trip, drivers, messages },
          );
          row.conversationsCount = threads.length;
          row.messageCount = messages.length;

          if (messages.length > 0) {
            const last = [...messages].sort(
              (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0),
            ).at(-1);
            const preview = tripChatPreviewText(row.lastMessage);
            if (!preview) {
              row.lastMessage = last;
              row.createdAt = last?.created_at ?? row.createdAt;
              row.senderId = String(last?.sender_id ?? row.senderId ?? "");
            }
          }
        } catch {
          row.conversationsCount = row.conversationsCount ?? 0;
        }
      }),
    );
  }
  return rows;
}

/** GET /api/trip-chat/{tripId} */
export async function fetchTripChatMessages(tripId, signal) {
  const normalizedId = normalizeTripId(tripId);
  if (!normalizedId) return [];
  const url = `${API_BASE}/trip-chat/${encodeURIComponent(normalizedId)}`;
  logTripChat("messages.request", {
    url,
    method: "GET",
    tripId: normalizedId,
    tripIdType: typeof tripId,
  });
  const res = await fetch(url, tripChatFetchInit({
    headers: await tripChatAuthHeaders(),
    signal,
  }));
  const json = await parseJsonResponse(res);
  const messages = parseTripChatMessagesResponse(json, normalizedId);
  logTripChat("messages.response", {
    status: res.status,
    ok: res.ok,
    tripId: normalizedId,
    messageCount: messages.length,
    keys: Object.keys(json || {}),
    firstIds: messages.slice(0, 5).map((m) => ({
      id: m.id,
      trip_id: m.trip_id ?? m.tripId,
      sender_id: m.sender_id,
      receiver_id: m.receiver_id,
    })),
  });
  return messages;
}

/**
 * POST /api/trip-chat/send
 * form-data: trip_id, sender_id, receiver_id, message, type, amount (لـ payment), attachments[]
 * الـ API بيحفظ المرفقات (صور/صوت) ويرجعها في attachments
 */
export function tripChatPaymentAmount(message) {
  if (!message || typeof message !== "object") return null;
  const raw = message.amount ?? message.payment_amount;
  if (raw == null || raw === "") return null;
  const n = Number(String(raw).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

/** رابط بوابة الدفع من رسالة type=payment */
export function tripChatPaymentLink(message) {
  if (!message || typeof message !== "object") return "";
  const direct =
    message.payment_link
    ?? message.payment_url
    ?? message.checkout_url
    ?? message.link
    ?? message.url;
  if (direct) return String(direct).trim();

  const text = String(message.message ?? "");
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  return match ? match[0].replace(/[),.;]+$/, "") : "";
}

export function buildPaymentChatMessage(note, gatewayLink) {
  const base = String(note ?? "").replace(/\u200b/g, "").trim() || "الرحلة";
  const link = String(gatewayLink ?? "").trim();
  if (!link) return base;
  if (base.includes(link)) return base;
  return `${base}\n${link}`;
}

export async function sendTripChatMessage({
  tripId,
  senderId,
  receiverId,
  message,
  attachments = [],
  uploadReceiverId,
  type,
  amount,
  paymentLink,
}) {
  const toId = String(uploadReceiverId || receiverId || "").trim();
  const fromId = stripChatUserPrefix(senderId);
  if (!tripId || !fromId || !toId) {
    throw new Error("بيانات الإرسال ناقصة");
  }

  const explicitType = String(type ?? "").toLowerCase();
  const isPayment = explicitType === "payment";

  if (isPayment) {
    const amtRaw = amount ?? message?.amount;
    if (amtRaw == null || amtRaw === "") {
      throw new Error("أدخل مبلغ الدفع");
    }
    const amt = Number(String(amtRaw).replace(/,/g, "").trim());
    if (!Number.isFinite(amt) || amt < 0) {
      throw new Error("مبلغ الدفع غير صالح");
    }
    const note = String(message ?? "").replace(/\u200b/g, "").trim() || "الرحلة";
    const gateway = String(paymentLink ?? "").trim();
    const text = buildPaymentChatMessage(note, gateway);

    const fd = new FormData();
    fd.append("trip_id", String(tripId));
    fd.append("sender_id", fromId);
    fd.append("receiver_id", toId);
    fd.append("message", text);
    fd.append("type", "payment");
    fd.append("amount", String(amt));
    if (gateway) {
      fd.append("payment_link", gateway);
      fd.append("link", gateway);
    }

    const res = await fetch(`${API_BASE}/trip-chat/send`, tripChatFetchInit({
      method: "POST",
      headers: await tripChatAuthHeaders(),
      body: fd,
    }));
    return parseJsonResponse(res);
  }

  const files = Array.isArray(attachments) ? attachments.filter(Boolean) : [];
  const prepared = [];
  for (const file of files.slice(0, 3)) {
    if (file?.type?.startsWith("image/")) {
      prepared.push(await compressImageFile(file));
    } else if (isAudioFile(file)) {
      try {
        prepared.push(await prepareAudioFileForUpload(file));
      } catch (e) {
        throw new Error(
          e?.message || "تعذر تجهيز التسجيل الصوتي — أعدي التسجيل أو أرفقي ملف wav/mp3",
        );
      }
    } else {
      prepared.push(file);
    }
  }

  const hasAudio = prepared.some((f) => isAudioFile(f));
  const hasImage = prepared.some((f) => String(f?.type || "").startsWith("image/"));
  const text = String(message ?? "").replace(/\u200b/g, "").trim()
    || (hasAudio ? "تسجيل صوت" : hasImage ? "صورة" : prepared.length ? "مرفق" : "");

  if (!text && prepared.length === 0) {
    throw new Error("أدخل رسالة أو أرفق ملف");
  }

  const msgType = hasAudio ? "audio" : hasImage ? "image" : resolveChatMessageType({ message: text, attachments: prepared, type });

  const fd = new FormData();
  fd.append("trip_id", String(tripId));
  fd.append("sender_id", fromId);
  fd.append("receiver_id", toId);
  fd.append("message", text || (hasAudio ? "تسجيل صوت" : "مرفق"));
  fd.append("type", msgType);
  prepared.forEach((file, i) => {
    const name = isAudioFile(file) ? audioUploadFileName(file, i) : (file?.name || `file-${i + 1}`);
    fd.append("attachments[]", file, name);
  });

  const res = await fetch(`${API_BASE}/trip-chat/send`, tripChatFetchInit({
    method: "POST",
    headers: await tripChatAuthHeaders(),
    body: fd,
  }));
  return parseJsonResponse(res);
}

/** معرفات السائق فقط (لتصفية الرسائل — بدون دمج كل المشاركين) */
export function tripDriverSideIds(thread, resolve = () => null) {
  const ids = new Set();
  const add = (v) => {
    const s = String(v ?? "").trim();
    if (s) ids.add(s);
  };
  const d = thread?.driver;
  if (d) {
    add(d.id);
    add(d.user_id);
    add(d.firebase_uid);
    add(d.uid);
    add(getDriverChatUserId(d));
  }
  add(thread?.partnerChatId);
  add(thread?.partnerId);
  const key = String(thread?.key ?? "");
  if (key.startsWith("chat:")) add(key.slice(5));
  else if (key && !key.startsWith("trip-")) add(key);

  [...ids].forEach((id) => {
    const r = resolve(id);
    if (r?.id) {
      add(r.id);
      add(getDriverChatUserId(r));
    }
  });
  return ids;
}

/** معرفات المشاركين في محادثة سائق (للتوافق — تشمل كل ما في الـ thread) */
export function tripThreadParticipantIds(thread) {
  if (!thread) return new Set();
  const ids = new Set(tripDriverSideIds(thread));
  if (thread.participantIds) {
    thread.participantIds.forEach((id) => {
      const s = String(id ?? "").trim();
      if (s) ids.add(s);
    });
  }
  return ids;
}

function driverPartyFromMessage(message, staff, resolve) {
  const sender = String(message?.sender_id ?? "").trim();
  const receiver = String(message?.receiver_id ?? "").trim();
  if (!sender || !receiver) return "";
  if (sender === receiver) return sender;

  const senderStaff = staff.has(sender);
  const receiverStaff = staff.has(receiver);

  if (senderStaff && !receiverStaff) return receiver;
  if (receiverStaff && !senderStaff) return sender;

  if (!senderStaff && !receiverStaff) {
    const sd = resolve(sender);
    const rd = resolve(receiver);
    if (sd && !rd) return sender;
    if (rd && !sd) return receiver;
    return sender;
  }
  return "";
}

/** هل الرسالة تخص محادثة هذا السائق/الطرف فقط؟ */
export function tripMessageMatchesThread(message, thread, { staff, resolve } = {}) {
  const staffSet = staff instanceof Set ? staff : collectStaffChatIds({});
  const resolveFn = typeof resolve === "function" ? resolve : () => null;
  if (!thread || thread.isTripFallback) return Boolean(thread?.isTripFallback);

  const party = driverPartyFromMessage(message, staffSet, resolveFn);
  if (!party) return false;

  const driverIds = tripDriverSideIds(thread, resolveFn);
  if (driverIds.has(party)) return true;

  const resolvedParty = resolveFn(party);
  if (resolvedParty?.id) {
    if (driverIds.has(String(resolvedParty.id))) return true;
    const chatUid = getDriverChatUserId(resolvedParty);
    if (chatUid && driverIds.has(chatUid)) return true;
  }

  if (resolvedParty?.id) {
    for (const id of driverIds) {
      const r = resolveFn(id);
      if (r?.id && String(r.id) === String(resolvedParty.id)) return true;
    }
  }

  return false;
}

function threadMatchesAssignedDriver(thread, tripDriver) {
  if (!tripDriver?.id || !thread) return false;
  const tripChatId = getDriverChatUserId(tripDriver);
  const key = String(thread.key ?? "");
  return String(tripDriver.id) === key
    || tripChatId === key
    || tripChatId === String(thread.partnerChatId ?? "")
    || tripChatId === String(thread.partnerId ?? "");
}

function stubDriver(partnerChatId) {
  const key = String(partnerChatId);
  return {
    id: key,
    user_id: key,
    name: "",
    last_name: "",
    phone: "",
  };
}

function safeParticipantName(value) {
  const s = String(value ?? "").trim();
  if (!s || looksLikeOpaqueChatLabel(s)) return "";
  if (/^سائق #\d+$/.test(s)) return "";
  return s;
}

function partyIdsForThread(thread) {
  const ids = new Set();
  const add = (v) => {
    const s = String(v ?? "").trim();
    if (s) ids.add(s);
  };
  add(thread?.partnerChatId);
  add(thread?.partnerId);
  const key = String(thread?.key ?? "");
  if (key.startsWith("chat:")) add(key.slice(5));
  else if (key && !key.startsWith("trip-")) add(key);
  const participants = thread?.participantIds;
  if (participants instanceof Set) {
    participants.forEach((id) => add(id));
  } else if (Array.isArray(participants)) {
    participants.forEach((id) => add(id));
  }
  return [...ids];
}

/** اسم الطرف (سائق/عميل) من رسائل الشات — وليس معرّف Firebase */
export function participantNameFromMessages(messages, partyId, staff) {
  const party = String(partyId ?? "").trim();
  if (!party) return "";
  const staffSet = staff instanceof Set ? staff : new Set();
  const list = Array.isArray(messages) ? messages : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    const sender = String(m?.sender_id ?? "").trim();
    const receiver = String(m?.receiver_id ?? "").trim();
    if (sender === party && !staffSet.has(sender)) {
      const n = safeParticipantName(
        m.sender_name
        ?? m.senderName
        ?? m.sender?.name
        ?? m.user?.name,
      );
      if (n) return n;
    }
    if (receiver === party && !staffSet.has(receiver)) {
      const n = safeParticipantName(
        m.receiver_name
        ?? m.receiverName
        ?? m.receiver?.name,
      );
      if (n) return n;
    }
  }
  return "";
}

function buildChatParticipantNameMap(drivers = [], salesByKey = null) {
  const map = new Map(salesByKey instanceof Map ? salesByKey : []);
  for (const d of Array.isArray(drivers) ? drivers : []) {
    const name = [d?.name, d?.last_name].filter(Boolean).join(" ").trim()
      || String(d?.full_name ?? d?.driver_name ?? "").trim();
    if (name && d?.id != null) mapChatUserAliases(map, d.id, name);
    const chatId = getDriverChatUserId(d);
    if (chatId && name) map.set(String(chatId), name);
  }
  return map;
}

function resolveParticipantDisplayName(thread, messages, staff, namesByChatId, resolveDriverFn) {
  for (const pid of partyIdsForThread(thread)) {
    if (staff.has(pid)) continue;
    const fromMsg = participantNameFromMessages(messages, pid, staff);
    if (fromMsg) return fromMsg;
    const fromMap = namesByChatId?.get?.(String(pid));
    if (fromMap && !looksLikeOpaqueChatLabel(fromMap)) return fromMap;
    const driver = resolveDriverFn?.(pid);
    const fromDriver = formatDriverContactName(driver);
    if (fromDriver) return fromDriver;
  }
  const stored = String(thread?.displayName ?? thread?.participantName ?? "").trim();
  if (stored && !looksLikeOpaqueChatLabel(stored)) return stored;
  return "";
}

function looksLikeOpaqueChatLabel(value) {
  const t = String(value ?? "").trim();
  if (!t) return false;
  const digits = t.replace(/\D/g, "");
  if (digits.length >= 10 && digits.length >= t.replace(/\s/g, "").length * 0.8) return true;
  if (t.length >= 16 && /^[a-zA-Z0-9_-]+$/.test(t)) return true;
  return false;
}

function buildDriverResolve(drivers = []) {
  const byUid = new Map();
  const byPhone = new Map();
  (Array.isArray(drivers) ? drivers : []).forEach((d) => {
    byUid.set(String(d.id), d);
    const chatId = getDriverChatUserId(d);
    if (chatId) byUid.set(String(chatId), d);
    [d.user_id, d.firebase_uid, d.uid, d.fcm_token?.replace(/^web_/, "")].forEach((alt) => {
      if (alt) byUid.set(String(alt), d);
    });
    const phone = normalizeChatPhone(d.phone);
    if (phone.length >= 8) byPhone.set(phone, d);
  });

  const resolve = (id) => {
    if (id == null || id === "") return null;
    const key = String(id);
    if (byUid.has(key)) return byUid.get(key);
    const phone = normalizeChatPhone(key);
    if (phone.length >= 8 && byPhone.has(phone)) return byPhone.get(phone);
    return null;
  };

  return { byUid, byPhone, resolve };
}

/** اسم ظاهر للمستخدم — بدون معرّفات طويلة أو أرقام هاتف */
export function formatDriverContactName(driver) {
  if (!driver) return "";
  let name = [driver.name, driver.last_name].filter(Boolean).join(" ").trim();
  const alt = driver.full_name ?? driver.fullName ?? driver.driver_name ?? "";
  if (!name && String(alt).trim()) name = String(alt).trim();
  name = name.replace(/\s*\d{8,}\s*$/, "").trim();
  if (name && !looksLikeOpaqueChatLabel(name)) return name;
  return "";
}

export function formatDriverPhoneLabel(driver) {
  const p = String(driver?.phone ?? "").trim();
  if (!p || looksLikeOpaqueChatLabel(p)) return "";
  return p;
}

export function humanThreadLabel(thread, tripDriver = null) {
  const driver = thread?.driver ?? tripDriver;
  const fromDriver = formatDriverContactName(driver);
  if (fromDriver) return fromDriver;

  const fromDisplay = String(thread?.displayName ?? thread?.participantName ?? "").trim();
  if (fromDisplay && !looksLikeOpaqueChatLabel(fromDisplay)) return fromDisplay;

  let raw = String(thread?.name ?? "").trim();
  raw = raw.replace(/\s*\d{8,}\s*$/, "").trim();
  if (raw && raw !== "محادثة الرحلة" && !looksLikeOpaqueChatLabel(raw) && !raw.startsWith("سائق #")) {
    return raw;
  }

  const fromTrip = tripDriver && threadMatchesAssignedDriver(thread, tripDriver)
    ? formatDriverContactName(tripDriver)
    : "";
  if (fromTrip) return fromTrip;

  const phone = formatDriverPhoneLabel(driver);
  if (phone) return phone;

  return "محادثة";
}

function finalizeTripChatThreads(threads, resolve) {
  const built = mergeConversationThreadsByDriver(threads, resolve);
  return built.map((t) => ({
    ...t,
    key: t.driver?.id
      && !String(t.driver.id).startsWith("trip-")
      && !String(t.key).startsWith("chat:")
      ? String(t.driver.id)
      : t.key,
    name: humanThreadLabel(t),
  }));
}

function normalizeChatPhone(value) {
  return String(value ?? "").replace(/\D/g, "");
}

function mergeConversationThreadsByDriver(threads, resolve) {
  const groups = new Map();

  for (const thread of threads) {
    let canonical = "";
    for (const id of tripDriverSideIds(thread, resolve)) {
      const d = resolve(id);
      if (d?.id) {
        canonical = `driver:${d.id}`;
        break;
      }
    }
    if (!canonical) {
      const drv = thread.driver;
      if (drv?.id && !String(drv.id).startsWith("trip-")) {
        const d = resolve(String(drv.id)) || drv;
        if (d?.id) canonical = `driver:${d.id}`;
      }
    }
    if (!canonical) {
      const partner = String(thread.partnerId ?? "");
      const fromPartner = resolve(partner);
      if (fromPartner?.id) canonical = `driver:${fromPartner.id}`;
    }
    if (!canonical) {
      const phone = normalizeChatPhone(thread.phone || thread.driver?.phone);
      if (phone.length >= 8) canonical = `phone:${phone}`;
    }
    if (!canonical) canonical = `key:${thread.key}`;

    const prev = groups.get(canonical);
    const participantIds = new Set(tripDriverSideIds(thread, resolve));
    if (!prev) {
      groups.set(canonical, {
        ...thread,
        participantIds,
      });
      continue;
    }

    tripDriverSideIds(thread, resolve).forEach((id) => prev.participantIds.add(id));
    if (thread.partnerChatId) prev.partnerChatId = prev.partnerChatId || thread.partnerChatId;
    const prevName = driverDisplayName(prev.driver, "");
    const nextName = driverDisplayName(thread.driver, "");
    if ((thread.lastAt || 0) >= (prev.lastAt || 0)) {
      prev.lastMessage = thread.lastMessage ?? prev.lastMessage;
      prev.lastAt = thread.lastAt;
      prev.key = thread.key || prev.key;
      prev.partnerId = thread.partnerId || prev.partnerId;
      if (nextName && (!prevName || prevName.startsWith("سائق #"))) {
        prev.driver = thread.driver;
        prev.name = thread.name || nextName;
      }
      prev.phone = prev.phone || thread.phone;
    } else if (nextName && (!prevName || prevName.startsWith("سائق #"))) {
      prev.driver = thread.driver;
      prev.name = thread.name || nextName;
      prev.phone = prev.phone || thread.phone;
    }
    groups.set(canonical, prev);
  }

  return [...groups.values()]
    .map((t) => ({
      ...t,
      key: t.driver?.id && !String(t.driver.id).startsWith("trip-") ? String(t.driver.id) : t.key,
      name: humanThreadLabel(t),
      participantIds: t.participantIds instanceof Set
        ? t.participantIds
        : new Set(tripDriverSideIds(t, resolve)),
    }))
    .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
}

/** يبني قائمة محادثات السائقين من رسائل الرحلة */
export function buildTripConversationThreads(messages = [], drivers = [], {
  myId = "",
  staffIds = null,
  tripDriver = null,
  tripDriverId = null,
  tripId = null,
} = {}) {
  const staff = staffIds instanceof Set
    ? staffIds
    : collectStaffChatIds({ fallbackId: myId });

  const { resolve } = buildDriverResolve(drivers);

  const threads = new Map();
  const tripParticipantIds = new Set();

  const touchThread = (threadKey, driver, message, partnerChatId) => {
    const key = String(threadKey);
    const party = String(partnerChatId ?? "").trim();
    const created = message?.created_at ? new Date(message.created_at).getTime() : 0;
    const prev = threads.get(key);
    const msgPartyName = party ? participantNameFromMessages([message], party, staff) : "";
    const participantIds = new Set(prev?.participantIds ?? []);
    const addSide = (id) => {
      const s = String(id ?? "").trim();
      if (!s) return;
      participantIds.add(s);
      const r = resolve(s);
      if (r?.id) {
        participantIds.add(String(r.id));
        const cu = getDriverChatUserId(r);
        if (cu) participantIds.add(cu);
      }
    };
    addSide(party);
    if (driver) {
      addSide(driver.id);
      addSide(getDriverChatUserId(driver));
    }

    const chatUserId = driver ? getDriverChatUserId(driver) || party : party;

    if (!prev || created >= prev.lastAt) {
      threads.set(key, {
        key,
        partnerChatId: party,
        partnerId: chatUserId,
        driver,
        displayName: msgPartyName || prev?.displayName || "",
        name: humanThreadLabel({
          driver,
          displayName: msgPartyName || prev?.displayName,
          name: driverDisplayName(driver, ""),
          partnerChatId: party,
        }),
        phone: driver?.phone || "",
        lastMessage: message || prev?.lastMessage || null,
        lastAt: Math.max(created, prev?.lastAt || 0),
        participantIds,
      });
    } else if (prev) {
      prev.participantIds = participantIds;
      prev.partnerChatId = prev.partnerChatId || party;
      if (msgPartyName) prev.displayName = msgPartyName;
      threads.set(key, prev);
    }
  };

  const list = Array.isArray(messages) ? messages : [];
  list.forEach((m) => {
    const sender = String(m?.sender_id ?? "");
    const receiver = String(m?.receiver_id ?? "");
    if (sender) tripParticipantIds.add(sender);
    if (receiver) tripParticipantIds.add(receiver);

    const party = driverPartyFromMessage(m, staff, resolve);
    if (!party) return;

    const driver = resolve(party);
    const threadKey = driver?.id ? String(driver.id) : `chat:${party}`;
    touchThread(threadKey, driver || stubDriver(party), m, party);
  });

  let built = finalizeTripChatThreads(
    [...threads.values()],
    resolve,
  );

  if (built.length === 0 && list.length > 0) {
    const tripKey = tripId ? `trip-${normalizeTripId(tripId)}` : "trip-conversation";
    const participantIds = new Set(tripParticipantIds);
    const last = [...list].sort(
      (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0),
    )[0];
    built = [{
      key: tripKey,
      partnerId: "",
      driver: { id: tripKey, name: "محادثة الرحلة", phone: "" },
      name: "محادثة الرحلة",
      phone: "",
      lastMessage: last,
      lastAt: last?.created_at ? new Date(last.created_at).getTime() : Date.now(),
      participantIds,
      isTripFallback: true,
    }];
  }

  logTripChat("threads.built", {
    tripId: tripId ? normalizeTripId(tripId) : null,
    messageCount: list.length,
    threadCount: built.length,
    threadKeys: built.map((t) => t.key),
    staffIdSample: [...staff].slice(0, 5),
  });
  return built;
}

/** يملأ اسم السائق الحقيقي من بيانات الرحلة أو قائمة السائقين */
export function enrichConversationThreads(threads = [], {
  trip = null,
  drivers = [],
  messages = [],
  staffIds = null,
  salesByKey = null,
} = {}) {
  const staff = staffIds instanceof Set ? staffIds : collectStaffChatIds({});
  const namesByChatId = buildChatParticipantNameMap(drivers, salesByKey);
  const tripDriver = trip?.driver ?? null;
  const tripDriverLabel = tripDriver ? driverDisplayName(tripDriver, "") : "";

  const byChatId = new Map();
  (Array.isArray(drivers) ? drivers : []).forEach((d) => {
    byChatId.set(String(d.id), d);
    const chatId = getDriverChatUserId(d);
    if (chatId) byChatId.set(String(chatId), d);
    [d.user_id, d.firebase_uid, d.uid].forEach((alt) => {
      if (alt) byChatId.set(String(alt), d);
    });
  });

  const inferPartnerChatId = () => {
    const counts = new Map();
    (Array.isArray(messages) ? messages : []).forEach((m) => {
      [m.sender_id, m.receiver_id].forEach((id) => {
        const s = String(id ?? "").trim();
        if (!s || staff.has(s)) return;
        counts.set(s, (counts.get(s) || 0) + 1);
      });
    });
    let best = "";
    let bestN = 0;
    counts.forEach((n, id) => {
      if (n > bestN) {
        bestN = n;
        best = id;
      }
    });
    return best;
  };

  const inferredId = inferPartnerChatId();
  const inferredDriver = inferredId ? byChatId.get(inferredId) : null;
  const list = Array.isArray(threads) ? threads : [];

  const { resolve } = buildDriverResolve(drivers);

  const mapped = list.map((thread) => {
    const key = String(thread.key ?? "");
    const partnerId = String(thread.partnerId ?? "");
    let driver = thread.driver;

    const fromList =
      byChatId.get(key)
      || byChatId.get(partnerId)
      || resolve(key)
      || resolve(partnerId)
      || (inferredId && (key === inferredId || partnerId === inferredId) ? inferredDriver : null);

    if (fromList) driver = fromList;

    if (tripDriver) {
      const tripChatId = getDriverChatUserId(tripDriver);
      const matchesTripDriver =
        String(tripDriver.id) === key
        || tripChatId === key
        || tripChatId === partnerId
        || tripChatId === String(thread.partnerChatId ?? "");
      if (matchesTripDriver) driver = tripDriver;
    }

    const pickName = (d) => {
      const label = driverDisplayName(d, "");
      return label && label !== "سائق" && !label.startsWith("سائق #") ? label : "";
    };

    const displayName = resolveParticipantDisplayName(
      { ...thread, driver: driver || thread.driver },
      messages,
      staff,
      namesByChatId,
      (pid) => byChatId.get(String(pid)) || resolve(pid),
    );

    const name = humanThreadLabel(
      {
        ...thread,
        driver: driver || thread.driver,
        displayName,
        name: displayName || pickName(driver) || thread.name,
      },
      tripDriver,
    );

    return {
      ...thread,
      driver: driver || thread.driver,
      displayName,
      name,
      phone: driver?.phone || thread.phone || "",
    };
  });

  return mergeConversationThreadsByDriver(mapped, resolve).map((t) => ({
    ...t,
    key: t.driver?.id
      && !String(t.driver.id).startsWith("trip-")
      && !String(t.key).startsWith("chat:")
      ? String(t.driver.id)
      : t.key,
    name: humanThreadLabel(t, tripDriver),
  }));
}

export function resolveDriverIdFromChat(chat, drivers = [], myId = "") {
  if (!chat) return "";
  const byUid = new Map();
  drivers.forEach((d) => {
    byUid.set(String(d.id), d);
    const chatId = getDriverChatUserId(d);
    if (chatId) byUid.set(String(chatId), d);
  });
  const sender = String(chat.senderId ?? chat.sender_id ?? "");
  const receiver = String(chat.receiverId ?? chat.receiver_id ?? "");
  if (byUid.has(sender)) return String(byUid.get(sender).id);
  if (byUid.has(receiver)) return String(byUid.get(receiver).id);
  if (myId && sender && sender !== String(myId)) return sender;
  if (myId && receiver && receiver !== String(myId)) return receiver;
  return receiver || sender;
}

export function formatChatTime(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
}

export function formatChatDateTime(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("ar-EG", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function driverDisplayName(driver, fallbackId = "") {
  if (!driver) {
    return looksLikeOpaqueChatLabel(fallbackId) ? "" : (fallbackId ? String(fallbackId) : "");
  }
  const full = [driver.name, driver.last_name].filter(Boolean).join(" ").trim();
  if (full) return full;
  const alt = driver.full_name ?? driver.fullName ?? driver.driver_name ?? "";
  if (String(alt).trim()) return String(alt).trim();
  if (fallbackId && !looksLikeOpaqueChatLabel(fallbackId)) return String(fallbackId);
  return "";
}
