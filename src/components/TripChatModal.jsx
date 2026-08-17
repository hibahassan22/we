import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Send, Paperclip, MapPin, Mic, Square, Link2, UserPlus, Pencil, ChevronRight } from "lucide-react";
import { useToast } from "../lib/toast";
import { useAuth } from "../hooks/useAuth";
import AppModal, { ModalField, modalInputClass } from "./ui/AppModal";
import MapPickerModal from "./ui/MapPickerModal";
import ChatMediaImage from "./ui/ChatMediaImage.jsx";
import ChatMessageTicks from "./ui/ChatMessageTicks.jsx";
import AssignTripModal from "./AssignTripModal";
import EditOfferedTripModal from "./EditOfferedTripModal";
import {
  fetchTripChatMessages,
  sendTripChatMessage,
  tripChatDisplayText,
  tripMessageImages,
  tripMessageAudios,
  buildTripConversationThreads,
  formatChatDateTime,
  driverDisplayName,
  formatDriverContactName,
  formatDriverPhoneLabel,
  humanThreadLabel,
  tripMessageMatchesThread,
  enrichConversationThreads,
  tripChatPaymentAmount,
  tripChatPaymentLink,
} from "../services/tripChatService.js";
import { fetchTripDetailsById } from "../services/tripService.js";
import {
  parseLocationMessage,
  isMessageRead,
  fetchAllDrivers,
  getDriverChatUserId,
} from "../services/driverSaleChatService.js";
import {
  computeTripUnreadByDriver,
  markTripThreadRead,
  subscribeTripChatUnread,
} from "../lib/tripChatUnread.js";
import { pickRecorderMimeType, audioExtensionForMime, prepareAudioFileForUpload } from "../lib/chatAudioUpload.js";
import { appendUniqueMessage, applyReadReceiptToMessages } from "../lib/chatRealtime.js";
import { useTripChatRealtime } from "../hooks/useChatRealtime.js";
import {
  collectStaffChatIds,
  getTripChatSenderId,
  isStaffChatId,
} from "../lib/chatIdentity.js";
import { getCurrentSale } from "../services/authService.js";
import { fetchSalesList, buildSalesNameByKey } from "../services/salesService.js";
import { logTripChat, normalizeTripId } from "../lib/tripChatDebug.js";
import { locationChatMessage } from "../lib/tripMapLocation.js";

function personName(person) {
  if (!person) return null;
  return [person.name, person.last_name].filter(Boolean).join(" ") || person.name || null;
}

function formatTime(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function previewText(message, attachments) {
  const location = parseLocationMessage(message);
  if (location) return "📍 موقع";
  const text = tripChatDisplayText(message);
  if (text) return text;
  const files = Array.isArray(attachments) ? attachments : [];
  const hasAudio = files.some((u) => /\.(webm|ogg|mp3|m4a|wav|aac|opus|mpeg|mpga|3gp|amr)(\?|$)/i.test(String(u)) || String(u).includes("/trip_chat/"));
  if (hasAudio || /AUDIO:|تسجيل صوت/i.test(String(message ?? ""))) return "🎤 تسجيل صوت";
  if (files.length > 0 || /صورة|https?:\/\/.+\.(jpg|jpeg|png|gif|webp)/i.test(String(message ?? ""))) return "📷 صورة";
  return "رسالة";
}

/**
 * TripChatModal — محادثة رحلة: قائمة سائقين + شات + أزرار إجراءات
 */
export default function TripChatModal({
  isOpen,
  onClose,
  tripId,
  tripLabel,
  trip = null,
  onTripUpdated,
  embedded = false,
  onActivity,
  onConversationStats,
}) {
  const active = isOpen || embedded;
  const toast = useToast();
  const { user } = useAuth();
  const bottomRef = useRef(null);
  const messagesScrollRef = useRef(null);
  const stickToBottomRef = useRef(true);

  const [messages, setMessages] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [selectedDriverId, setSelectedDriverId] = useState("");
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendingLocation, setSendingLocation] = useState(false);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [assignOpen, setAssignOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [newDriverOpen, setNewDriverOpen] = useState(false);
  const [newDriverSearch, setNewDriverSearch] = useState("");
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [localTrip, setLocalTrip] = useState(trip);
  const [salesNameByKey, setSalesNameByKey] = useState(() => new Map());
  const fileInputRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const recordStreamRef = useRef(null);

  const myId = user?.uid ?? user?.id ?? "";
  const staffIds = useMemo(
    () => collectStaffChatIds({ sale: getCurrentSale(), fallbackId: myId }),
    [myId],
  );
  const chatSenderId = useMemo(
    () => getTripChatSenderId({ sale: getCurrentSale(), fallbackUserId: myId }),
    [myId],
  );

  useEffect(() => {
    if (active) setLocalTrip(trip);
  }, [active, trip]);

  const driverMap = useMemo(() => {
    const map = new Map();
    drivers.forEach((d) => {
      map.set(String(d.id), d);
      const chatId = getDriverChatUserId(d);
      if (chatId) map.set(String(chatId), d);
    });
    return map;
  }, [drivers]);

  const resolveDriver = useCallback((id) => {
    if (!id) return null;
    return driverMap.get(String(id)) || null;
  }, [driverMap]);

  const loadChatData = useCallback(async () => {
    const normalizedTripId = normalizeTripId(tripId);
    if (!normalizedTripId) return;
    setLoading(true);
    try {
      const [msgs, driverList, tripDetails, salesList] = await Promise.all([
        fetchTripChatMessages(normalizedTripId),
        fetchAllDrivers(),
        fetchTripDetailsById(normalizedTripId).catch(() => null),
        fetchSalesList().catch(() => []),
      ]);

      const tripRecord = tripDetails?.trip ?? tripDetails ?? trip;
      if (tripRecord) setLocalTrip(tripRecord);

      setMessages(msgs);
      setDrivers(driverList);
      setSalesNameByKey(buildSalesNameByKey(salesList));

      const tripDriver = tripRecord?.driver ?? trip?.driver ?? null;
      const tripDriverId = tripRecord?.driver_id ?? trip?.driver_id ?? tripDriver?.id;
      const rawThreads = buildTripConversationThreads(msgs, driverList, {
        myId: chatSenderId || myId,
        staffIds,
        tripDriver,
        tripDriverId,
        tripId: normalizedTripId,
      });
      const threads = enrichConversationThreads(rawThreads, {
        trip: tripRecord ?? trip,
        drivers: driverList,
        messages: msgs,
        staffIds,
        salesByKey: buildSalesNameByKey(salesList),
      });

      const nextSelected = (() => {
        const fallbackKey = threads[0]?.key ?? (msgs.length ? `trip-${normalizedTripId}` : "");
        return fallbackKey ? String(fallbackKey) : "";
      })();

      const compactChat =
        typeof window !== "undefined"
        && window.matchMedia("(max-width: 1023px)").matches;
      setSelectedDriverId(compactChat ? "" : nextSelected);

      logTripChat("modal.loaded", {
        listTripId: normalizedTripId,
        apiMessageCount: msgs.length,
        threadCount: threads.length,
        selectedDriverId: nextSelected,
        threadKeys: threads.map((t) => t.key),
      });
    } catch (err) {
      logTripChat("modal.error", { tripId: normalizeTripId(tripId), message: err.message });
      toast.error(err.message || "فشل تحميل المحادثة");
    } finally {
      setLoading(false);
    }
  }, [tripId, trip, toast, myId, chatSenderId, staffIds]);

  useEffect(() => {
    if (!active) return;
    setSelectedDriverId("");
    setInputText("");
    setAttachments([]);
    setAssignOpen(false);
    setEditOpen(false);
    setNewDriverOpen(false);
    setNewDriverSearch("");
    setPaymentOpen(false);
    setPaymentNote("");
    stickToBottomRef.current = true;
    loadChatData();
  }, [active, loadChatData]);

  useEffect(() => {
    if (active) return undefined;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try { mediaRecorderRef.current.stop(); } catch { /* ignore */ }
    }
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    recordStreamRef.current?.getTracks?.().forEach((t) => t.stop());
    setRecording(false);
    setRecordSecs(0);
    return undefined;
  }, [active]);

  const scrollMessagesToBottom = useCallback((force = false) => {
    const el = messagesScrollRef.current;
    if (!el) return;
    if (!force && !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, []);

  const handleMessagesScroll = () => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 80;
  };

  useEffect(() => {
    stickToBottomRef.current = true;
    scrollMessagesToBottom(true);
  }, [selectedDriverId, scrollMessagesToBottom]);

  useEffect(() => {
    scrollMessagesToBottom(false);
  }, [messages, scrollMessagesToBottom]);

  const isDriverId = useCallback(
    (id) => Boolean(resolveDriver(id)),
    [resolveDriver],
  );

  /** محادثات السائقين فقط من رسائل الرحلة + اسم السائق وآخر تاريخ */
  const conversationThreads = useMemo(() => {
    const tripDriver = localTrip?.driver ?? trip?.driver ?? null;
    const tripDriverId = localTrip?.driver_id ?? trip?.driver_id ?? tripDriver?.id;
    const raw = buildTripConversationThreads(messages, drivers, {
      myId: chatSenderId || myId,
      staffIds,
      tripDriver,
      tripDriverId,
      tripId: normalizeTripId(tripId),
    });
    return enrichConversationThreads(raw, {
      trip: localTrip ?? trip,
      drivers,
      messages,
      staffIds,
      salesByKey: salesNameByKey,
    });
  }, [messages, drivers, myId, chatSenderId, staffIds, localTrip, trip, tripId, salesNameByKey]);

  const conversationThreadsWithDraft = useMemo(() => {
    const base = [...conversationThreads];
    if (!selectedDriverId) return base;
    if (base.some((t) => String(t.key) === String(selectedDriverId))) return base;
    const d = resolveDriver(selectedDriverId);
    if (!d) return base;
    const chatId = getDriverChatUserId(d) || String(d.id);
    const participantIds = new Set([String(d.id), chatId].filter(Boolean));
    return [
      {
        key: String(d.id),
        partnerId: chatId,
        driver: d,
        name: formatDriverContactName(d) || formatDriverPhoneLabel(d) || "محادثة",
        phone: d.phone || "",
        lastMessage: null,
        lastAt: Date.now(),
        participantIds,
        isDraft: true,
      },
      ...base,
    ].sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
  }, [conversationThreads, selectedDriverId, resolveDriver]);

  const filterMessageToThread = useCallback((m, thread) => {
    if (!thread) return false;
    if (thread.isDraft) return false;
    if (thread.isTripFallback) return true;
    return tripMessageMatchesThread(m, thread, { staff: staffIds, resolve: resolveDriver });
  }, [staffIds, resolveDriver]);

  const matchesSelectedThread = useCallback((m, selectedId) => {
    if (!selectedId) return false;
    const thread = conversationThreadsWithDraft.find((t) => String(t.key) === String(selectedId));
    return filterMessageToThread(m, thread);
  }, [conversationThreadsWithDraft, filterMessageToThread]);

  const startChatWithDriver = useCallback((d) => {
    if (!d?.id) return;
    setSelectedDriverId(String(d.id));
    setNewDriverOpen(false);
    setNewDriverSearch("");
    stickToBottomRef.current = true;
  }, []);

  const handleClose = useCallback(() => {
    const tid = normalizeTripId(tripId);
    if (tid && conversationThreads.length && onConversationStats) {
      onConversationStats({
        tripId: tid,
        conversationsCount: conversationThreads.length,
      });
    }
    onClose?.();
  }, [tripId, conversationThreads.length, onConversationStats, onClose]);

  const threadMessages = useMemo(() => {
    const sorted = [...messages].sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at),
    );
    if (!sorted.length || !selectedDriverId) return [];

    const thread = conversationThreadsWithDraft.find(
      (t) => String(t.key) === String(selectedDriverId),
    );
    if (!thread) return [];
    if (thread.isDraft) return [];
    return sorted.filter((m) => filterMessageToThread(m, thread));
  }, [messages, selectedDriverId, conversationThreadsWithDraft, filterMessageToThread]);

  useEffect(() => {
    if (!active) return;
    logTripChat("modal.view", {
      tripId: normalizeTripId(tripId),
      messagesInState: messages.length,
      threadMessagesShown: threadMessages.length,
      selectedDriverId,
      threadCount: conversationThreads.length,
    });
  }, [active, tripId, messages.length, threadMessages.length, selectedDriverId, conversationThreads.length]);

  const selectedThread = useMemo(
    () => conversationThreadsWithDraft.find((t) => String(t.key) === String(selectedDriverId)) || null,
    [conversationThreadsWithDraft, selectedDriverId],
  );

  useTripChatRealtime(
    tripId,
    useCallback((msg) => {
      setMessages((prev) => appendUniqueMessage(prev, msg));
      onActivity?.();
    }, [onActivity]),
    active && Boolean(tripId),
    {
      messages,
      participantA: chatSenderId || myId,
      participantB: selectedThread?.partnerChatId || selectedThread?.partnerId || "",
      onRead: (receipt) => {
        setMessages((prev) => applyReadReceiptToMessages(prev, receipt));
      },
    },
  );

  const selectedDriver = selectedThread?.driver || resolveDriver(selectedDriverId);

  const selectedDriverLabel = useMemo(() => {
    if (!selectedDriverId) return "اختاري محادثة من القائمة";
    if (selectedThread?.isDraft) {
      return humanThreadLabel(selectedThread, localTrip?.driver ?? trip?.driver);
    }
    if (selectedThread && !selectedThread.lastMessage && !selectedThread.isTripFallback) {
      return "محادثة";
    }
    const label = selectedThread
      ? humanThreadLabel(selectedThread, localTrip?.driver ?? trip?.driver)
      : driverDisplayName(selectedDriver)
        || driverDisplayName(localTrip?.driver ?? trip?.driver);
    return label || "محادثة";
  }, [selectedDriverId, selectedThread, selectedDriver, localTrip, trip]);

  const [unreadTick, setUnreadTick] = useState(0);
  useEffect(() => subscribeTripChatUnread(() => setUnreadTick((n) => n + 1)), []);

  const unreadStats = useMemo(() => {
    void unreadTick;
    return computeTripUnreadByDriver(messages, conversationThreads, {
      tripId,
      myId: chatSenderId || myId,
    });
  }, [messages, conversationThreads, tripId, myId, chatSenderId, unreadTick]);

  const markSelectedThreadRead = useCallback(() => {
    if (!tripId || !selectedDriverId) return;
    const threadMsgs = messages.filter((m) => matchesSelectedThread(m, selectedDriverId));
    const latest = threadMsgs.reduce((max, m) => {
      const t = m?.created_at ? new Date(m.created_at).getTime() : 0;
      return t > max ? t : max;
    }, Date.now());
    markTripThreadRead(tripId, selectedDriverId, latest);
  }, [tripId, selectedDriverId, messages, matchesSelectedThread]);

  useEffect(() => {
    if (!active || !selectedDriverId) return;
    markSelectedThreadRead();
  }, [active, selectedDriverId, messages.length, markSelectedThreadRead]);

  const handlePickFiles = (e) => {
    const files = Array.from(e.target.files || []).filter(
      (f) => f.type.startsWith("image/") || f.type.startsWith("audio/"),
    );
    if (files.length) setAttachments((prev) => [...prev, ...files]);
    e.target.value = "";
  };

  const removeAttachment = (index) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  const stopRecordingCleanup = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    recordStreamRef.current?.getTracks?.().forEach((t) => t.stop());
    recordStreamRef.current = null;
    mediaRecorderRef.current = null;
    setRecording(false);
    setRecordSecs(0);
  };

  const deliverMessage = useCallback(async ({ text = "", files = [] }) => {
    const driver = selectedThread?.driver || driverMap.get(String(selectedDriverId));
    const chatReceiverId = selectedThread?.partnerId
      || getDriverChatUserId(driver)
      || selectedDriverId;
    const res = await sendTripChatMessage({
      tripId,
      senderId: chatSenderId || myId,
      receiverId: chatReceiverId,
      uploadReceiverId: chatReceiverId,
      message: text,
      attachments: files,
    });
    const newMsg = res?.data;
    if (newMsg) {
      setMessages((prev) => appendUniqueMessage(prev, newMsg));
    } else {
      const msgs = await fetchTripChatMessages(tripId);
      setMessages(msgs);
    }
  }, [tripId, myId, chatSenderId, selectedDriverId, selectedThread, driverMap]);

  const startRecording = async () => {
    if (recording || sending) return;
    if (!selectedDriverId) {
      toast.error("اختاري سائقًا أولًا قبل التسجيل");
      return;
    }

    if (!window.isSecureContext) {
      toast.error("التسجيل يحتاج فتح الموقع على HTTPS");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("المتصفح لا يدعم الوصول للميكروفون");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      toast.error("التسجيل الصوتي غير مدعوم في هذا المتصفح");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      recordStreamRef.current = stream;
      recordChunksRef.current = [];

      const mimeType = pickRecorderMimeType();
      let recorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 12000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 12000 });
      } catch {
        try {
          recorder = mimeType
            ? new MediaRecorder(stream, { mimeType })
            : new MediaRecorder(stream);
        } catch {
          recorder = new MediaRecorder(stream);
        }
      }
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordChunksRef.current.push(e.data);
      };

      recorder.onerror = () => {
        stopRecordingCleanup();
        toast.error("توقف التسجيل بسبب خطأ في الميكروفون");
      };

      recorder.onstop = () => {
        const chunks = [...recordChunksRef.current];
        const blobType = (recorder.mimeType || mimeType || "audio/webm").split(";")[0];
        stopRecordingCleanup();
        if (!chunks.length) {
          toast.error("التسجيل فارغ — جرّبي مرة أخرى");
          return;
        }
        const blob = new Blob(chunks, { type: blobType || "audio/webm" });
        if (blob.size < 200) {
          toast.error("التسجيل قصير جداً — جرّبي مرة أخرى");
          return;
        }
        const ext = audioExtensionForMime(blobType);
        const rawFile = new File([blob], `voice-${Date.now()}.${ext}`, {
          type: blob.type || blobType || "audio/webm",
        });
        // إرسال فوري زي واتساب
        (async () => {
          if (!selectedDriverId || !myId) {
            setAttachments((prev) => [...prev, rawFile]);
            return;
          }
          setSending(true);
          stickToBottomRef.current = true;
          try {
            const file = await prepareAudioFileForUpload(rawFile);
            await deliverMessage({ text: "", files: [file] });
            requestAnimationFrame(() => scrollMessagesToBottom(true));
          } catch (err) {
            setAttachments((prev) => [...prev, rawFile]);
            toast.error(err.message || "فشل إرسال التسجيل");
          } finally {
            setSending(false);
          }
        })();
      };

      try {
        recorder.start(200);
      } catch {
        recorder.start();
      }

      setRecording(true);
      setRecordSecs(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSecs((s) => {
          const next = s + 1;
          // السيرفر بيقبل رفع الصوت عبر driver-sale-chat — حد عملي للتسجيل
          if (next >= 120) {
            const rec = mediaRecorderRef.current;
            if (rec && rec.state === "recording") {
              try {
                rec.requestData?.();
                rec.stop();
              } catch { /* ignore */ }
              toast.info("تم إيقاف التسجيل تلقائيًا (الحد الأقصى دقيقتان)");
            }
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      stopRecordingCleanup();
      const name = err?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        toast.error("اسمحي بالوصول للميكروفون من إعدادات المتصفح");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        toast.error("لا يوجد ميكروفون متصل بالجهاز");
      } else if (name === "NotReadableError" || name === "TrackStartError") {
        toast.error("الميكروفون مستخدم من تطبيق آخر");
      } else if (name === "SecurityError") {
        toast.error("المتصفح منع الوصول للميكروفون (يلزم HTTPS)");
      } else {
        toast.error(err?.message ? `تعذر التسجيل: ${err.message}` : "تعذر بدء التسجيل");
      }
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        if (recorder.state === "recording") recorder.requestData?.();
        recorder.stop();
      } catch {
        stopRecordingCleanup();
      }
    } else {
      stopRecordingCleanup();
    }
  };

  const handleSend = async () => {
    if ((!inputText.trim() && attachments.length === 0) || !selectedDriverId || !myId) {
      if (!myId) toast.error("يجب تسجيل الدخول لإرسال رسالة");
      return;
    }
    setSending(true);
    stickToBottomRef.current = true;
    try {
      await deliverMessage({ text: inputText, files: attachments });
      setInputText("");
      setAttachments([]);
      requestAnimationFrame(() => scrollMessagesToBottom(true));
    } catch (err) {
      toast.error(err.message || "فشل إرسال الرسالة");
    } finally {
      setSending(false);
    }
  };

  const handleSendLocation = () => {
    if (!selectedDriverId || !myId) {
      if (!myId) toast.error("يجب تسجيل الدخول لإرسال رسالة");
      return;
    }
    setLocationPickerOpen(true);
  };

  const handleConfirmChatLocation = async (coords) => {
    setLocationPickerOpen(false);
    const text = locationChatMessage(coords);
    if (!text) {
      toast.error("موقع غير صالح");
      return;
    }
    setSendingLocation(true);
    stickToBottomRef.current = true;
    try {
      await deliverMessage({ text });
      requestAnimationFrame(() => scrollMessagesToBottom(true));
    } catch (err) {
      toast.error(err.message || "فشل إرسال الموقع");
    } finally {
      setSendingLocation(false);
    }
  };

  const openPaymentModal = () => {
    const remaining =
      localTrip?.remaining_amount ??
      trip?.remaining_amount ??
      localTrip?.total_price ??
      trip?.total_price ??
      localTrip?.price ??
      trip?.price ??
      "";
    setPaymentAmount(remaining !== "" && remaining != null ? String(remaining) : "");
    setPaymentNote(tripLabel?.trim() || "الرحلة");
    setPaymentOpen(true);
  };

  const handleSendPaymentInChat = async () => {
    if (!selectedDriverId) {
      toast.error("اختاري محادثة سائق لإرسال طلب الدفع");
      return;
    }
    if (paymentAmount === "" || paymentAmount == null) {
      toast.error("أدخل مبلغ الدفع");
      return;
    }
    setPaymentLoading(true);
    try {
      const driver = selectedThread?.driver || driverMap.get(String(selectedDriverId));
      const chatReceiverId = selectedThread?.partnerId
        || getDriverChatUserId(driver)
        || selectedDriverId;

      const res = await sendTripChatMessage({
        tripId,
        senderId: chatSenderId || myId,
        receiverId: chatReceiverId,
        uploadReceiverId: chatReceiverId,
        message: paymentNote?.trim() || "الرحلة",
        type: "payment",
        amount: paymentAmount,
      });
      const newMsg = res?.data;

      if (newMsg) {
        setMessages((prev) => appendUniqueMessage(prev, newMsg));
      } else {
        const msgs = await fetchTripChatMessages(tripId);
        setMessages(msgs);
      }
      toast.success("تم إرسال طلب الدفع في الشات");
      setPaymentOpen(false);
    } catch (err) {
      toast.error(err.message || "فشل إرسال طلب الدفع");
    } finally {
      setPaymentLoading(false);
    }
  };

  const editTrip = localTrip || trip;

  if (!active && !embedded) return null;
  if (embedded && !tripId) return null;

  const showMobileChat = Boolean(selectedDriverId);
  const showMobileList = !showMobileChat;

  const chatPanel = (
        <div
          className={
            `flex flex-col overflow-hidden rounded-2xl border border-gray-200 min-h-0 min-w-0 `
            + (embedded ? "h-full" : "h-[min(70vh,620px)] max-lg:h-full max-lg:flex-1 -mx-1 max-lg:mx-0 max-lg:border-0 max-lg:rounded-none")
          }
          dir="rtl"
        >
          {/* أزرار الإجراءات */}
          <div className="shrink-0 grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2 px-2 sm:px-3 py-2 bg-white border-b border-gray-200">
            <button
              type="button"
              onClick={openPaymentModal}
              className="inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg bg-[#c9a84c] text-white text-[11px] sm:text-xs font-bold hover:bg-[#b8973f] transition-colors col-span-2 sm:col-span-1"
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">طلب دفع في الشات</span>
            </button>
            <button
              type="button"
              onClick={() => setAssignOpen(true)}
              className="inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg bg-[#4a4746] text-white text-[11px] sm:text-xs font-bold hover:bg-black transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">إسناد الرحلة</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!editTrip) {
                  toast.error("بيانات الرحلة غير متوفرة للتعديل");
                  return;
                }
                setEditOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 text-[11px] sm:text-xs font-bold hover:bg-gray-50 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">تعديل الرحلة</span>
            </button>
          </div>

          <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden">
            <aside
              className={
                "w-full lg:w-[240px] shrink-0 border-l border-gray-200 bg-[#f0f2f5] flex flex-col min-h-0 min-w-0 "
                + (showMobileList ? "flex" : "hidden lg:flex")
              }
            >
              <div className="px-3 py-2.5 border-b border-gray-200 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-gray-700">محادثات الرحلة</p>
                  <div className="flex items-center gap-1.5">
                    {unreadStats.unreadMessages > 0 && (
                      <span className="text-[10px] font-bold text-white bg-red-500 rounded-full px-2 py-0.5">
                        {unreadStats.unreadMessages}
                      </span>
                    )}
                    <button
                      type="button"
                      title="بدء محادثة مع سائق جديد"
                      onClick={() => { setNewDriverOpen((v) => !v); setNewDriverSearch(""); }}
                      className="w-6 h-6 rounded-full bg-[#075e54] text-white flex items-center justify-center hover:bg-[#128c7e] transition-colors text-base leading-none"
                    >
                      +
                    </button>
                  </div>
                </div>
                <p className="text-[10px] text-gray-400 mt-0.5">
                  {conversationThreads.length} محادثة
                  {unreadStats.unreadDrivers > 0 ? ` · ${unreadStats.unreadDrivers} غير مقروء` : ""}
                </p>
                {newDriverOpen && (
                  <div className="mt-2">
                    <input
                      autoFocus
                      type="text"
                      value={newDriverSearch}
                      onChange={(e) => setNewDriverSearch(e.target.value)}
                      placeholder="ابحث بالاسم أو الجوال..."
                      className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs text-right outline-none focus:border-[#075e54]/50 focus:ring-1 focus:ring-[#075e54]/20"
                    />
                    <div className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-md divide-y divide-gray-50">
                      {drivers
                        .filter((d) => {
                          const q = newDriverSearch.trim().toLowerCase();
                          if (!q) return true;
                          const name = formatDriverContactName(d).toLowerCase();
                          return (
                            name.includes(q)
                            || String(d.phone || "").includes(q)
                            || String(d.id).toLowerCase().includes(q)
                          );
                        })
                        .slice(0, 30)
                        .map((d) => {
                          const name = formatDriverContactName(d) || "بدون اسم";
                          const phone = formatDriverPhoneLabel(d);
                          return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => startChatWithDriver(d)}
                            className="w-full text-right px-3 py-2.5 text-xs hover:bg-[#e8f5f3] transition-colors"
                          >
                            <p className="font-semibold text-gray-800 truncate">{name}</p>
                            {phone ? (
                              <p className="text-[10px] text-gray-400 mt-0.5 truncate" dir="ltr">{phone}</p>
                            ) : null}
                          </button>
                          );
                        })}
                      {drivers.filter((d) => {
                        const q = newDriverSearch.trim().toLowerCase();
                        if (!q) return true;
                        return formatDriverContactName(d).toLowerCase().includes(q) || String(d.phone || "").includes(q) || String(d.id).toLowerCase().includes(q);
                      }).length === 0 && (
                        <p className="text-center text-xs text-gray-400 py-3">لا توجد نتائج</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <div className="flex-1 overflow-y-auto">
                {loading && conversationThreads.length === 0 ? (
                  <div className="flex justify-center py-8">
                    <div className="w-6 h-6 border-2 border-[#075e54] border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : conversationThreadsWithDraft.length === 0 ? (
                  <p className="text-center text-xs text-gray-500 px-3 py-8 leading-relaxed">
                    لا توجد محادثات على هذه الرحلة بعد
                  </p>
                ) : (
                  conversationThreadsWithDraft.map((thread) => {
                    const active = String(thread.key) === String(selectedDriverId);
                    const last = thread.lastMessage;
                    const displayName = thread.isDraft
                      ? humanThreadLabel(thread, localTrip?.driver ?? trip?.driver)
                      : thread.lastMessage
                        ? humanThreadLabel(thread, localTrip?.driver ?? trip?.driver)
                        : "محادثة";
                    const unread = unreadStats.byDriver.get(String(thread.key)) || 0;
                    return (
                      <button
                        key={thread.key}
                        type="button"
                        onClick={() => setSelectedDriverId(thread.key)}
                        className={`w-full text-right px-3 py-3 border-b border-gray-200/80 transition-colors ${
                          active
                            ? "bg-white border-r-2 border-r-[#075e54]"
                            : unread > 0
                              ? "bg-red-50/70 hover:bg-red-50"
                              : "hover:bg-white/70"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <div className={`relative w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                            active ? "bg-[#075e54] text-white" : "bg-[#128c7e]/20 text-[#075e54]"
                          }`}>
                            {(displayName || "؟")[0]}
                            {unread > 0 && !active && (
                              <span className="absolute -top-0.5 -left-0.5 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center border-2 border-[#f0f2f5]">
                                {unread > 99 ? "99+" : unread}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm truncate ${unread > 0 ? "font-extrabold text-gray-900" : "font-bold text-gray-800"}`}>
                              {displayName}
                            </p>
                            <p className={`text-[11px] truncate mt-0.5 ${unread > 0 ? "text-gray-700 font-medium" : "text-gray-500"}`}>
                              {thread.isDraft
                                ? "محادثة جديدة"
                                : last
                                  ? previewText(last.message, last.attachments)
                                  : (formatDriverPhoneLabel(thread.driver) || "بدون رسائل")}
                            </p>
                          </div>
                          <div className="shrink-0 self-start mt-0.5 flex flex-col items-end gap-1">
                            {last?.created_at && (
                              <span className="text-[10px] text-gray-400">
                                {formatChatDateTime(last.created_at)}
                              </span>
                            )}
                            {unread > 0 && (
                              <span className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                                {unread > 99 ? "99+" : unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* منطقة الشات */}
            <div
              className={
                "flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden "
                + (showMobileChat ? "flex" : "hidden lg:flex")
              }
            >
              <div className="shrink-0 flex items-center gap-2 sm:gap-3 px-2 sm:px-4 py-2.5 sm:py-3 bg-[#075e54] text-white">
                <button
                  type="button"
                  className="lg:hidden shrink-0 w-9 h-9 rounded-full bg-white/15 flex items-center justify-center hover:bg-white/25 transition-colors"
                  aria-label="رجوع لقائمة المحادثات"
                  onClick={() => setSelectedDriverId("")}
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#128c7e] flex items-center justify-center text-sm font-bold shrink-0">
                  {(selectedDriverLabel || "؟")[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold truncate">
                    {selectedDriverLabel}
                  </p>
                  <p className="text-[11px] text-white/70 truncate" dir="ltr">
                    {formatDriverPhoneLabel(selectedDriver) || selectedThread?.phone || "محادثة الرحلة"}
                  </p>
                </div>
              </div>

              <div
                ref={messagesScrollRef}
                onScroll={handleMessagesScroll}
                className="flex-1 overflow-y-auto overflow-x-hidden px-2 sm:px-3 py-3 sm:py-4 space-y-1.5 min-w-0"
                style={{
                  backgroundColor: "#e5ddd5",
                  backgroundImage: "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23c8c3bc' fill-opacity='0.18'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")",
                }}
              >
                {loading ? (
                  <div className="flex justify-center py-12">
                    <div className="w-7 h-7 border-2 border-[#075e54] border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : !selectedDriverId ? (
                  <p className="text-center text-sm text-gray-500 py-10 bg-white/60 rounded-xl mx-4 px-4">
                    اختاري محادثة من القائمة الجانبية
                  </p>
                ) : threadMessages.length === 0 ? (
                  <p className="text-center text-sm text-gray-500 py-10 bg-white/60 rounded-xl mx-4 px-4">
                    لا توجد رسائل — ابدأ المحادثة
                  </p>
                ) : (
                  threadMessages.map((m, i) => {
                    const isOutgoing = isStaffChatId(m.sender_id, staffIds)
                      || String(m.sender_id) === String(chatSenderId)
                      || String(m.sender_id) === String(myId)
                      || (!chatSenderId && !myId && !isDriverId(m.sender_id));
                    const prev = threadMessages[i - 1];
                    const showDate = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
                    const images = tripMessageImages(m);
                    const audios = tripMessageAudios(m);
                    const displayText = tripChatDisplayText(m.message);
                    const isPaymentMsg = String(m.type ?? "").toLowerCase() === "payment";
                    const paymentAmt = isPaymentMsg ? tripChatPaymentAmount(m) : null;
                    const paymentUrl = isPaymentMsg ? tripChatPaymentLink(m) : "";
                    const location = parseLocationMessage(m.message);
                    const read = isMessageRead(m);

                    return (
                      <div key={m.id}>
                        {showDate && (
                          <div className="flex justify-center my-3">
                            <span className="text-[11px] text-gray-600 bg-white/90 shadow-sm px-3 py-1 rounded-lg">
                              {new Date(m.created_at).toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "short" })}
                            </span>
                          </div>
                        )}
                        <div className={`flex mb-1 ${isOutgoing ? "justify-end" : "justify-start"}`}>
                          <div
                            className={`relative max-w-[min(88vw,78%)] sm:max-w-[78%] px-3 pt-2 pb-1 shadow-sm text-sm leading-relaxed break-words ${
                              audios.length > 0 ? "min-w-[min(280px,92vw)]" : ""
                            } ${
                              isOutgoing
                                ? "bg-[#d9fdd3] text-gray-900 rounded-2xl rounded-tl-sm"
                                : "bg-white text-gray-900 rounded-2xl rounded-tr-sm"
                            }`}
                          >
                            {isPaymentMsg ? (
                              <div className="text-right">
                                <p className="text-[11px] font-bold text-[#075e54] mb-1">💳 بوابة دفع</p>
                                {displayText && !paymentUrl && (
                                  <p className="whitespace-pre-wrap break-words text-gray-800">{displayText}</p>
                                )}
                                {displayText && paymentUrl && (
                                  <p className="whitespace-pre-wrap break-words text-gray-800">
                                    {displayText.split(paymentUrl)[0]?.trim()}
                                  </p>
                                )}
                                {paymentAmt != null && (
                                  <p className="mt-1.5 text-base font-bold text-gray-900 tabular-nums">
                                    {paymentAmt.toLocaleString("ar-EG")} ر.س
                                  </p>
                                )}
                                {paymentUrl && (
                                  <a
                                    href={paymentUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="mt-2 inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-lg bg-[#075e54] text-white text-xs font-bold hover:bg-[#128c7e]"
                                  >
                                    <Link2 className="w-3.5 h-3.5" />
                                    ادفع الآن
                                  </a>
                                )}
                              </div>
                            ) : location ? (
                              <a
                                href={location.url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1.5 font-semibold text-[#075e54]"
                              >
                                <MapPin className="w-4 h-4 shrink-0" />
                                التوجه لموقع اللقاء
                              </a>
                            ) : (
                              displayText && <p className="whitespace-pre-wrap break-words text-right">{displayText}</p>
                            )}
                            {images.length > 0 && (
                              <div className={`grid gap-1.5 ${images.length > 1 ? "grid-cols-2" : "grid-cols-1"} ${displayText && !location ? "mt-1.5" : ""}`}>
                                {images.map((url, idx) => (
                                  <a
                                    key={idx}
                                    href={url.startsWith("data:") ? undefined : url}
                                    target={url.startsWith("data:") ? undefined : "_blank"}
                                    rel="noreferrer"
                                    className="block"
                                    onClick={url.startsWith("data:") ? (e) => e.preventDefault() : undefined}
                                  >
                                    <ChatMediaImage src={url} className="w-full max-h-44 object-cover rounded-lg border border-black/10" />
                                  </a>
                                ))}
                              </div>
                            )}
                            {audios.length > 0 && (
                              <div className={`space-y-2 ${(displayText || images.length) && !location ? "mt-1.5" : ""}`}>
                                {audios.map((url, idx) => (
                                  <div
                                    key={idx}
                                    className="flex flex-col gap-1.5 rounded-xl bg-black/5 px-2 py-2 w-full"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="shrink-0 w-8 h-8 rounded-full bg-[#075e54] text-white flex items-center justify-center">
                                        <Mic className="w-4 h-4" />
                                      </span>
                                      <audio
                                        controls
                                        preload="metadata"
                                        playsInline
                                        src={url}
                                        className="block flex-1 h-10 w-full min-w-[11rem] max-w-full"
                                      />
                                    </div>
                                    <a
                                      href={url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-[10px] text-[#075e54] font-semibold text-right hover:underline"
                                    >
                                      فتح التسجيل في تبويب جديد
                                    </a>
                                  </div>
                                ))}
                              </div>
                            )}
                            {!displayText && !location && images.length === 0 && audios.length === 0 && (
                              /تسجيل صوت/i.test(String(m.message ?? "")) ? (
                                <div className="flex items-center gap-2 rounded-xl bg-black/5 px-2 py-2 w-full max-w-full min-w-0">
                                  <span className="shrink-0 w-8 h-8 rounded-full bg-gray-400 text-white flex items-center justify-center">
                                    <Mic className="w-4 h-4" />
                                  </span>
                                  <span className="text-xs text-gray-500">تسجيل صوت غير متاح</span>
                                </div>
                              ) : /صورة/i.test(String(m.message ?? "")) ? (
                                <p className="text-xs text-gray-400 text-right">صورة غير متاحة</p>
                              ) : null
                            )}
                            <div className={`flex items-center gap-1 mt-0.5 ${isOutgoing ? "justify-start" : "justify-end"}`}>
                              <span className={`text-[10px] leading-none ${isOutgoing ? "text-gray-500/80" : "text-gray-400"}`}>
                                {formatTime(m.created_at)}
                              </span>
                              {isOutgoing && <ChatMessageTicks read={read} />}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <div className="shrink-0 bg-[#f0f2f5] border-t border-gray-200 px-2 sm:px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-2">
                    {attachments.map((file, idx) => (
                      <div key={idx} className="relative rounded-lg overflow-hidden border border-gray-300 bg-white">
                        {file.type.startsWith("audio/") ? (
                          <div className="flex items-center gap-2 px-2 py-1.5 min-w-[160px]">
                            <Mic className="w-4 h-4 text-[#075e54] shrink-0" />
                            <audio controls preload="metadata" className="h-8 max-w-[140px]">
                              <source src={URL.createObjectURL(file)} type={file.type} />
                            </audio>
                          </div>
                        ) : (
                          <div className="w-14 h-14">
                            <img src={URL.createObjectURL(file)} alt="مرفق" className="w-full h-full object-cover" />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => removeAttachment(idx)}
                          className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/60 text-white text-xs flex items-center justify-center hover:bg-black"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {recording && (
                  <div className="flex items-center justify-between gap-3 mb-2 px-2 py-1.5 rounded-xl bg-red-50 border border-red-100">
                    <div className="flex items-center gap-2 text-red-600 text-sm font-semibold">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                      جاري التسجيل… {formatDuration(recordSecs)}
                    </div>
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-500 text-white text-xs font-bold hover:bg-red-600"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      إيقاف
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-1 sm:gap-2 min-w-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,audio/*"
                    multiple
                    onChange={handlePickFiles}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={sending || recording || !selectedDriverId}
                    title="إرفاق صورة أو صوت"
                    className="shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-full text-gray-500 hover:text-[#075e54] hover:bg-white flex items-center justify-center transition-colors disabled:opacity-40"
                  >
                    <Paperclip className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={recording ? stopRecording : startRecording}
                    disabled={sending || !selectedDriverId}
                    title={recording ? "إيقاف التسجيل" : "تسجيل صوت"}
                    className={`shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-colors disabled:opacity-40 ${
                      recording
                        ? "bg-red-500 text-white hover:bg-red-600"
                        : "text-gray-500 hover:text-[#075e54] hover:bg-white"
                    }`}
                  >
                    {recording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-5 h-5" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleSendLocation}
                    disabled={sending || sendingLocation || recording || !selectedDriverId}
                    title="اختيار موقع اللقاء وإرساله"
                    className="shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-full text-gray-500 hover:text-[#075e54] hover:bg-white flex items-center justify-center transition-colors disabled:opacity-40"
                  >
                    {sendingLocation ? (
                      <div className="w-4 h-4 border-2 border-[#075e54] border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <MapPin className="w-5 h-5" />
                    )}
                  </button>
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()}
                    placeholder={selectedDriverId ? "اكتب رسالة..." : "اختاري سائقًا أولًا..."}
                    disabled={sending || recording || !selectedDriverId}
                    className="flex-1 min-w-0 rounded-full border-0 bg-white px-3 sm:px-4 py-2 sm:py-2.5 text-sm text-right outline-none focus:ring-1 focus:ring-[#075e54]/30 disabled:opacity-50 shadow-sm"
                  />
                  <button
                    type="button"
                    onClick={handleSend}
                    disabled={sending || recording || (!inputText.trim() && attachments.length === 0) || !selectedDriverId}
                    className="shrink-0 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#075e54] text-white flex items-center justify-center hover:bg-[#128c7e] transition-colors disabled:opacity-40 shadow-sm"
                  >
                    <Send className="w-5 h-5 -scale-x-100" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
  );

  return (
    <>
      {embedded ? (
        chatPanel
      ) : (
        <AppModal
          isOpen={isOpen}
          onClose={handleClose}
          title={`محادثة الرحلة #${tripId}`}
          subtitle={tripLabel}
          size="2xl"
          bodyScroll={false}
          mobileFullHeight
        >
          {chatPanel}
        </AppModal>
      )}

      <AssignTripModal
        isOpen={assignOpen}
        tripId={tripId}
        tripTotalPrice={localTrip?.total_price ?? localTrip?.price ?? trip?.total_price ?? trip?.price ?? ""}
        onClose={() => setAssignOpen(false)}
        zIndex={10050}
        onSuccess={(result) => {
          const driverId = result?.driver_id ?? result?.data?.driver_id;
          const driver = result?.driver ?? result?.data?.driver;
          setAssignOpen(false);
          setLocalTrip((prev) => ({
            ...(prev || trip || { id: tripId }),
            driver_id: driverId ?? driver?.id ?? prev?.driver_id,
            driver: driver ?? (driverId ? { id: driverId } : prev?.driver),
          }));
          if (driverId) setSelectedDriverId(String(driverId));
          onTripUpdated?.(result);
          loadChatData();
        }}
      />

      {editTrip && (
        <EditOfferedTripModal
          isOpen={editOpen}
          trip={editTrip}
          onClose={() => setEditOpen(false)}
          zIndex={10050}
          onSuccess={(result) => {
            const updated = result?.trip ?? result;
            setEditOpen(false);
            if (updated) {
              setLocalTrip((prev) => ({ ...(prev || {}), ...updated }));
            }
            onTripUpdated?.(result);
          }}
        />
      )}

      <AppModal
        isOpen={paymentOpen}
        onClose={() => !paymentLoading && setPaymentOpen(false)}
        title="طلب دفع في الشات"
        subtitle={tripLabel ? `الرحلة #${tripId} — ${tripLabel}` : `الرحلة #${tripId}`}
        size="sm"
        zIndex={10050}
        isSubmitting={paymentLoading}
      >
        <div className="space-y-4" dir="rtl">
          <p className="text-xs text-gray-500 leading-relaxed">
            يُرسل للسيرفر رسالة <span className="font-mono text-[10px]">type=payment</span> بالمبلغ — تطبيق السائق يعرض بوابة الدفع (بدون رابط Stripe منفصل).
          </p>
          <ModalField label="المبلغ المطلوب" required>
            <input
              type="number"
              min="0"
              step="0.01"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              className={modalInputClass}
              placeholder="مثال: 20"
              disabled={paymentLoading}
            />
          </ModalField>
          <ModalField label="نص الرسالة" hint="الافتراضي: الرحلة">
            <input
              type="text"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              className={modalInputClass}
              placeholder="الرحلة"
              disabled={paymentLoading}
            />
          </ModalField>
          <button
            type="button"
            onClick={handleSendPaymentInChat}
            disabled={paymentLoading || !selectedDriverId}
            className="w-full inline-flex items-center justify-center gap-1.5 py-3 rounded-xl bg-[#075e54] text-white text-sm font-bold hover:bg-[#128c7e] transition-colors disabled:opacity-50"
          >
            <Send className="w-4 h-4 -scale-x-100" />
            {paymentLoading ? "جاري الإرسال..." : "إرسال طلب الدفع"}
          </button>
        </div>
      </AppModal>

      {locationPickerOpen && (
        <MapPickerModal
          title="اختر موقع اللقاء"
          confirmLabel="إرسال موقع اللقاء"
          onClose={() => setLocationPickerOpen(false)}
          onConfirm={handleConfirmChatLocation}
        />
      )}
    </>
  );
}
