import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageCircle, RefreshCw } from "lucide-react";
import { useGlobalSearch } from "../hooks/useGlobalSearch";
import { useToast } from "../lib/toast";
import { useAuth } from "../hooks/useAuth";
import TripChatModal from "./TripChatModal";
import { useTripChatListRealtime } from "../hooks/useChatRealtime.js";
import {
  fetchTripChatsList,
  enrichTripChatListConversationCounts,
  tripChatPreviewText,
  formatChatDateTime,
  upsertTripChatListFromMessage,
} from "../services/tripChatService.js";
import { normalizeTripId } from "../lib/tripChatDebug.js";

const PULL_THRESHOLD_PX = 72;

export default function ConversationsPage() {
  const { searchQuery } = useGlobalSearch();
  const toast = useToast();
  const { user } = useAuth();
  const myId = user?.uid ?? user?.id ?? "";

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [enriching, setEnriching] = useState(false);
  const [chatModal, setChatModal] = useState({ open: false, tripId: null, tripLabel: "", trip: null });

  const pullRef = useRef({ startY: 0, pulling: false, distance: 0 });

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError("");
    try {
      const list = await fetchTripChatsList(undefined, { skipEnrich: true });
      setRows(list);
      setLoading(false);
      setRefreshing(false);
      setEnriching(true);
      await enrichTripChatListConversationCounts(list);
      setRows([...list]);
    } catch (err) {
      const msg = err.message || "فشل تحميل المحادثات";
      setError(msg);
      if (!silent) {
        toast.error(msg);
        setRows([]);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
      setEnriching(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const tripRealtimeEntries = useMemo(
    () => rows
      .filter((r) => r.tripId && r.senderId && r.receiverId)
      .map((r) => ({
        tripId: r.tripId,
        userA: r.senderId,
        userB: r.receiverId,
      })),
    [rows],
  );

  useTripChatListRealtime(
    tripRealtimeEntries,
    useCallback((incoming) => {
      setRows((prev) => upsertTripChatListFromMessage(prev, incoming, {
        myId,
        activeTripId: chatModal.open ? chatModal.tripId : null,
      }));
    }, [myId, chatModal.open, chatModal.tripId]),
    tripRealtimeEntries.length > 0,
  );

  const filtered = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter(
      (r) =>
        String(r.tripId).includes(term)
        || tripChatPreviewText(r.lastMessage).toLowerCase().includes(term)
        || String(r.senderName || "").toLowerCase().includes(term)
        || String(r.lastMessage?.message || r.lastMessage || "").toLowerCase().includes(term),
    );
  }, [rows, searchQuery]);

  const openChat = (row) => {
    const id = normalizeTripId(row.tripId);
    setRows((prev) => prev.map((r) => (
      String(r.tripId) === id ? { ...r, unreadCount: 0 } : r
    )));
    setChatModal({
      open: true,
      tripId: id,
      tripLabel: `رحلة #${id}`,
      trip: row.trip ?? { id },
    });
  };

  const onTouchStart = (e) => {
    if (window.scrollY > 8) return;
    pullRef.current = {
      startY: e.touches[0].clientY,
      pulling: true,
      distance: 0,
    };
  };

  const onTouchMove = (e) => {
    const state = pullRef.current;
    if (!state.pulling) return;
    const distance = e.touches[0].clientY - state.startY;
    if (distance > 0) state.distance = distance;
  };

  const onTouchEnd = () => {
    const { pulling, distance } = pullRef.current;
    pullRef.current = { startY: 0, pulling: false, distance: 0 };
    if (pulling && distance >= PULL_THRESHOLD_PX && !refreshing && !loading) {
      load({ silent: true });
    }
  };

  return (
    <div
      className="w-full space-y-5 pb-8"
      dir="rtl"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="text-right">
          <h1 className="text-xl font-bold text-gray-800">المحادثات</h1>
          <p className="text-xs text-gray-400 mt-0.5">جدول الرحلات — اضغطي على أي صف لفتح محادثات الرحلة</p>
        </div>
        <button
          type="button"
          onClick={() => load({ silent: true })}
          disabled={loading || refreshing}
          className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading || refreshing ? "animate-spin" : ""}`} />
          تحديث
        </button>
      </div>

      {enriching && (
        <p className="text-center text-xs text-gray-400 -mt-2">جاري تحميل تفاصيل المحادثات…</p>
      )}

      {refreshing && !enriching && (
        <p className="text-center text-xs text-gray-400 -mt-2">جاري التحديث…</p>
      )}

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3 bg-[#faf9f7]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#f3ead4] text-[#9C6402] flex items-center justify-center">
              <MessageCircle className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-gray-800">سجل محادثات الرحلات</h3>
          </div>
          <span className="text-xs font-semibold text-gray-500 bg-white border border-gray-100 rounded-full px-3 py-1">
            {filtered.length} رحلة
          </span>
        </div>

        {error && !loading && rows.length === 0 ? (
          <div className="text-center py-16 px-6 space-y-3">
            <p className="text-sm text-red-600">{error}</p>
            <button
              type="button"
              onClick={() => load()}
              className="text-xs font-semibold text-[#9C6402] hover:underline"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : loading && rows.length === 0 ? (
          <div className="flex justify-center py-16">
            <div className="w-10 h-10 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-center text-gray-400 text-sm py-16">
            {rows.length === 0 ? "لا توجد محادثات" : "لا توجد نتائج للبحث"}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-sm text-right min-w-[720px]">
              <colgroup>
                <col style={{ width: "13%" }} />
                <col style={{ width: "11%" }} />
                <col style={{ width: "40%" }} />
                <col style={{ width: "18%" }} />
                <col style={{ width: "18%" }} />
              </colgroup>
              <thead>
                <tr className="bg-[#f9f6f0] border-b border-gray-100">
                  <th className="px-4 py-3.5 text-xs font-semibold text-gray-500 whitespace-nowrap">الرحلة</th>
                  <th className="px-4 py-3.5 text-xs font-semibold text-gray-500 whitespace-nowrap text-center">
                    عدد المحادثات
                  </th>
                  <th className="px-4 py-3.5 text-xs font-semibold text-gray-500">آخر رسالة</th>
                  <th className="px-4 py-3.5 text-xs font-semibold text-gray-500 whitespace-nowrap">تاريخ آخر رسالة</th>
                  <th className="px-4 py-3.5 text-xs font-semibold text-gray-500 whitespace-nowrap text-center">الإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.map((row) => (
                  <tr
                    key={row.tripId}
                    role="button"
                    tabIndex={0}
                    onClick={() => openChat(row)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openChat(row);
                      }
                    }}
                    className="hover:bg-[#fffcf5] cursor-pointer transition-colors group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a84c]/40"
                  >
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2 font-bold text-gray-800">
                        <span className="w-8 h-8 rounded-lg bg-[#f9f6f0] text-[#9C6402] text-xs font-extrabold flex items-center justify-center group-hover:bg-[#c9a84c] group-hover:text-white transition-colors">
                          #
                        </span>
                        {row.tripId}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-center text-gray-700">
                      <span className="inline-block min-w-[2ch] tabular-nums font-semibold">
                        {row.conversationsCount != null ? row.conversationsCount : (enriching ? "…" : "—")}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 max-w-0">
                      <p className="truncate text-gray-600">
                        {row.senderName ? (
                          <span className="text-gray-800 font-semibold">{row.senderName}: </span>
                        ) : null}
                        {tripChatPreviewText(row.lastMessage) || "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-gray-500 text-xs whitespace-nowrap">
                      {formatChatDateTime(row.createdAt) || row.time || "—"}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-center">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4a4746] text-white text-xs font-bold group-hover:bg-[#c9a84c] transition-colors pointer-events-none">
                        <MessageCircle className="w-3.5 h-3.5" />
                        فتح
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <TripChatModal
        isOpen={chatModal.open}
        tripId={chatModal.tripId}
        tripLabel={chatModal.tripLabel}
        trip={chatModal.trip}
        onClose={() => {
          setChatModal({ open: false, tripId: null, tripLabel: "", trip: null });
          load({ silent: true });
        }}
        onConversationStats={({ tripId, conversationsCount }) => {
          setRows((prev) => prev.map((r) => (
            String(r.tripId) === String(tripId)
              ? { ...r, conversationsCount }
              : r
          )));
        }}
        onTripUpdated={() => load({ silent: true })}
      />
    </div>
  );
}
