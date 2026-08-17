import { useState, useEffect, useRef } from "react";
import AppModal, { modalInputClass } from "./AppModal";
import {
  mapsUrlForPoint,
  parseCoordsFromMapsInput,
  looksLikeShortMapsLink,
  extractMapsUrlFromText,
  extractPlaceNameFromShare,
  sanitizeMapsPaste,
} from "../../lib/tripMapLocation.js";
import { expandShortMapsLink } from "../../lib/expandMapsLink.js";

function normalizePoint(point) {
  if (!point) return null;
  const lat = Math.round(Number(point.lat) * 1e7) / 1e7;
  const lng = Math.round(Number(point.lng) * 1e7) / 1e7;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

function formatPointLabel(point) {
  const p = normalizePoint(point);
  if (!p) return "";
  return `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
}

/**
 * حقل إحداثيات: لينك خرائط مختصر أو lat,lng — أو فتح الخريطة.
 * onCoords({lat,lng}) بعد فك اللينك.
 */
export function MapPointButton({
  label,
  hasCoords,
  onClick,
  onCoords,
  placeholder = "لينك خرائط أو إحداثيات…",
}) {
  const coords =
    hasCoords && typeof hasCoords === "object"
    && Number.isFinite(Number(hasCoords.lat))
    && Number.isFinite(Number(hasCoords.lng))
      ? { lat: Number(hasCoords.lat), lng: Number(hasCoords.lng) }
      : null;

  const [text, setText] = useState(() => formatPointLabel(coords) || String(label || ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lastAppliedRef = useRef("");
  const autoTriedRef = useRef("");

  useEffect(() => {
    const next = formatPointLabel(coords) || "";
    if (next) {
      setText(next);
      lastAppliedRef.current = next;
      setError("");
    } else if (!busy) {
      if (lastAppliedRef.current && text === lastAppliedRef.current) {
        setText("");
        lastAppliedRef.current = "";
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sync from parent coords only
  }, [coords?.lat, coords?.lng]);

  const mapsUrl = coords ? mapsUrlForPoint(coords) : null;

  const applyPoint = (point) => {
    const p = normalizePoint(point);
    if (!p) return false;
    const display = formatPointLabel(p);
    setText(display);
    lastAppliedRef.current = display;
    setError("");
    onCoords?.(p);
    return true;
  };

  const resolveText = async (raw) => {
    const q = sanitizeMapsPaste(raw);
    if (!q) return;
    if (q === lastAppliedRef.current) return;

    setBusy(true);
    setError("");
    try {
      let point = parseCoordsFromMapsInput(q);
      const url = extractMapsUrlFromText(q) || (looksLikeShortMapsLink(q) ? q : null);
      if (!point && url) {
        point = await expandShortMapsLink(q);
      }
      if (point && applyPoint(point)) return;
      if (url || looksLikeShortMapsLink(q)) {
        setError("تعذر تحديد الموقع من اللينك");
      } else if (q.includes(",") || q.includes("،")) {
        setError("صيغة الإحداثيات غير صحيحة — مثال: 24.80956, 46.88261");
      }
    } catch {
      setError("فشل قراءة الموقع");
    } finally {
      setBusy(false);
    }
  };

  // لينك مختصر كامل → يحدد الموقع على الخريطة تلقائياً (مرة واحدة لكل نص)
  useEffect(() => {
    const q = sanitizeMapsPaste(text);
    if (!q || busy) return;
    if (q === lastAppliedRef.current) return;
    if (autoTriedRef.current === q) return;
    const isShort =
      looksLikeShortMapsLink(q)
      || /^https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|share\.google)\//i.test(q);
    if (!isShort) return;
    autoTriedRef.current = q;
    const t = window.setTimeout(() => {
      resolveText(q);
    }, 450);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5 items-stretch">
        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError("");
          }}
          onBlur={() => {
            if (text.trim() && text.trim() !== lastAppliedRef.current) {
              resolveText(text);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              resolveText(text);
            }
          }}
          placeholder={busy ? "جاري فك اللينك…" : placeholder}
          disabled={busy}
          dir="ltr"
          className={`${modalInputClass} flex-1 text-left text-xs ${
            coords ? "border-[#c9a84c] bg-amber-50" : ""
          } disabled:opacity-70`}
        />
        <button
          type="button"
          onClick={onClick}
          title="فتح الخريطة"
          className="shrink-0 w-11 rounded-xl border border-gray-200 bg-white hover:border-[#c9a84c] flex items-center justify-center transition-colors"
        >
          <svg className="w-4 h-4 text-[#c9a84c]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
          </svg>
        </button>
      </div>
      {busy && (
        <p className="text-[10px] text-[#c9a84c] text-right">جاري تحديد الموقع…</p>
      )}
      {error && (
        <p className="text-[10px] text-red-600 text-right">{error}</p>
      )}
      {mapsUrl && (
        <a
          href={mapsUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[11px] text-[#075e54] font-semibold hover:underline"
        >
          فتح موقع اللقاء
        </a>
      )}
    </div>
  );
}

export default function MapPickerModal({
  title,
  onClose,
  onConfirm,
  initialPoint = null,
  confirmLabel = "تأكيد الموقع",
}) {
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const [selected, setSelected] = useState(initialPoint);
  const [search, setSearch] = useState("");
  const [ready, setReady] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const autoSearchTriedRef = useRef("");

  useEffect(() => {
    if (!document.getElementById("leaflet-css")) {
      const link = document.createElement("link");
      link.id = "leaflet-css";
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(link);
    }
    if (window.L) {
      setReady(true);
      return;
    }
    if (document.getElementById("leaflet-js")) {
      document.getElementById("leaflet-js").addEventListener("load", () => setReady(true));
      return;
    }
    const script = document.createElement("script");
    script.id = "leaflet-js";
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.onload = () => setReady(true);
    document.head.appendChild(script);
  }, []);

  const placeOnMap = (lat, lng, zoom = 16) => {
    const map = mapInstanceRef.current;
    if (!map || !window.L) return;
    const pos = {
      lat: Math.round(Number(lat) * 1e7) / 1e7,
      lng: Math.round(Number(lng) * 1e7) / 1e7,
    };
    setSelected(pos);
    map.setView([pos.lat, pos.lng], zoom);
    if (markerRef.current) markerRef.current.remove();
    markerRef.current = window.L.marker([pos.lat, pos.lng]).addTo(map);
  };

  useEffect(() => {
    if (!ready || !mapRef.current || mapInstanceRef.current) return;

    const L = window.L;
    const start = initialPoint?.lat != null && initialPoint?.lng != null
      ? [initialPoint.lat, initialPoint.lng]
      : [24.7136, 46.6753];
    const map = L.map(mapRef.current).setView(start, initialPoint ? 15 : 12);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap",
    }).addTo(map);

    if (initialPoint?.lat != null && initialPoint?.lng != null) {
      setSelected({ lat: initialPoint.lat, lng: initialPoint.lng });
      markerRef.current = L.marker([initialPoint.lat, initialPoint.lng]).addTo(map);
    }

    map.on("click", (e) => {
      placeOnMap(e.latlng.lat, e.latlng.lng);
    });

    mapInstanceRef.current = map;
    setTimeout(() => map.invalidateSize(), 100);
  }, [ready, initialPoint]);

  useEffect(() => () => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }
  }, []);

  const runSearchWithText = async (text) => {
    const q = sanitizeMapsPaste(text);
    if (!q) return;

    // لو الخريطة لسه بتحمّل — استنى شوية وحاول تاني
    if (!mapInstanceRef.current || !window.L) {
      setSearch(q);
      setSearchError("جاري تجهيز الخريطة…");
      for (let i = 0; i < 20; i += 1) {
        await new Promise((r) => setTimeout(r, 200));
        if (mapInstanceRef.current && window.L) break;
      }
      if (!mapInstanceRef.current || !window.L) {
        setSearchError("استني الخريطة تحمّل ثم اضغطي بحث تاني");
        return;
      }
    }

    setSearch(q);
    setSearchError("");
    setSearching(true);

    try {
      let point = parseCoordsFromMapsInput(q);
      const mapsUrl = extractMapsUrlFromText(q) || (looksLikeShortMapsLink(q) ? q : null);
      const needsExpand =
        !point
        && Boolean(mapsUrl)
        && (
          looksLikeShortMapsLink(mapsUrl)
          || /google\.|maps\.|goo\.gl|apple\.com\/maps|share\.google/i.test(mapsUrl)
        );

      if (needsExpand) {
        point = await expandShortMapsLink(q);
      }

      if (point) {
        placeOnMap(point.lat, point.lng);
        setSearchError("");
        return;
      }

      const nameQuery = extractPlaceNameFromShare(q) || (!mapsUrl ? q : null);
      if (nameQuery) {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(nameQuery)}&format=json&limit=1`,
          { headers: { "Accept-Language": "ar,en", "User-Agent": "DrivoAdmin/1.0" } },
        );
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          placeOnMap(parseFloat(data[0].lat), parseFloat(data[0].lon));
          return;
        }
      }

      if (needsExpand) {
        setSearchError("تعذر تحديد الموقع من اللينك — جرّبي تاني أو حطي إحداثيات");
        return;
      }

      setSearchError("ما لقيناش المكان — جرّبي لينك أو إحداثيات أو اسم أوضح");
    } catch (err) {
      console.error("[MapPicker search]", err);
      setSearchError("فشل البحث — تأكدي من الاتصال وحاولي تاني");
    } finally {
      setSearching(false);
    }
  };

  const handleSearch = () => runSearchWithText(search);

  // لما يتكتب لينك مختصر كامل — حدّد الموقع على الخريطة تلقائياً (مرة لكل نص)
  useEffect(() => {
    const q = sanitizeMapsPaste(search);
    if (!q || searching) return;
    if (autoSearchTriedRef.current === q) return;
    const isShort =
      looksLikeShortMapsLink(q)
      || /^https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|share\.google)\//i.test(q);
    if (!isShort) return;
    autoSearchTriedRef.current = q;
    const t = window.setTimeout(() => {
      runSearchWithText(q);
    }, 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const mapsUrl = selected ? mapsUrlForPoint(selected) : null;

  return (
    <AppModal
      isOpen
      onClose={onClose}
      title={title}
      size="lg"
      footer={
        <div className="space-y-2">
          <p className="text-xs text-gray-400 text-center">اضغط على الخريطة لتحديد موقع اللقاء</p>
          {mapsUrl && (
            <div className="grid grid-cols-2 gap-2">
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 w-full py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
              >
                فتح موقع اللقاء
              </a>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(mapsUrl);
                  } catch {
                    /* ignore */
                  }
                }}
                className="flex items-center justify-center gap-1.5 w-full py-2 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold hover:bg-gray-50"
              >
                نسخ رابط اللقاء
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => selected && onConfirm(selected)}
            disabled={!selected}
            className="w-full py-2.5 bg-[#4a4644] text-white text-sm font-semibold rounded-xl hover:bg-black transition-colors disabled:opacity-40"
          >
            {selected
              ? `${confirmLabel} (${selected.lat.toFixed(4)}, ${selected.lng.toFixed(4)})`
              : "اختر موقعاً على الخريطة أولاً"}
          </button>
        </div>
      }
    >
      <div className="space-y-2 mb-3">
        <div className="flex gap-2">
          <button
            type="button"
            id="map-picker-search-btn"
            onClick={handleSearch}
            disabled={searching || !search.trim()}
            className="px-3 py-2 bg-[#c9a84c] text-white text-xs rounded-xl hover:bg-[#b8973d] transition-colors shrink-0 disabled:opacity-50"
          >
            {searching ? "..." : "بحث"}
          </button>
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (searchError) setSearchError("");
            }}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            placeholder="لينك خرائط أو إحداثيات أو اسم…"
            className={`${modalInputClass} flex-1`}
            dir="ltr"
          />
        </div>
        {searchError && (
          <p className="text-[11px] text-red-600 text-right bg-red-50 border border-red-100 rounded-lg px-2.5 py-1.5">
            {searchError}
          </p>
        )}
      </div>
      <div className="relative rounded-xl overflow-hidden" style={{ height: "50vh" }}>
        {!ready && (
          <div className="absolute inset-0 flex items-center justify-center bg-gray-50 text-gray-400 text-sm gap-2 z-10">
            <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
            </svg>
            جاري تحميل الخريطة...
          </div>
        )}
        <div ref={mapRef} className="w-full h-full" />
      </div>
    </AppModal>
  );
}
