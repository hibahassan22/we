/** استخراج وعرض إحداثيات الموقع المحدد من الخريطة على الرحلة */

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function sourcesFromTrip(trip) {
  if (!trip || typeof trip !== "object") return [];
  const list = [
    trip,
    trip.main_passenger,
    trip["الراكب الاساسي"],
    trip["الراكب الأساسي"],
    trip.route,
    trip.location,
  ];
  if (Array.isArray(trip.passengers) && trip.passengers[0]) {
    list.push(trip.passengers[0]);
  }
  if (Array.isArray(trip.trip_passengers) && trip.trip_passengers[0]) {
    list.push(trip.trip_passengers[0]);
  }
  return list.filter(Boolean);
}

function parseCoordPair(value) {
  if (typeof value !== "string" || !value.includes(",")) return null;
  const [a, b] = value.split(",").map((s) => num(s.trim()));
  if (a == null || b == null) return null;
  return { lat: a, lng: b };
}

function pickPoint(sources, { latKeys, lngKeys, pairKeys = [] }) {
  for (const src of sources) {
    for (let i = 0; i < latKeys.length; i += 1) {
      const lat = num(src[latKeys[i]]);
      const lng = num(src[lngKeys[i]]);
      if (lat != null && lng != null) return { lat, lng };
    }
    for (const key of pairKeys) {
      const point = parseCoordPair(src[key]);
      if (point) return point;
    }
  }
  return null;
}

export function extractTripMapPoints(trip) {
  const sources = sourcesFromTrip(trip);
  return {
    from: pickPoint(sources, {
      latKeys: ["start_lat", "from_lat", "pickup_lat", "origin_lat"],
      lngKeys: ["start_lng", "from_lng", "pickup_lng", "origin_lng"],
      pairKeys: ["start_coords", "from_coords", "pickup_coords"],
    }),
    to: pickPoint(sources, {
      latKeys: ["end_lat", "to_lat", "dropoff_lat", "destination_lat"],
      lngKeys: ["end_lng", "to_lng", "dropoff_lng", "destination_lng"],
      pairKeys: ["end_coords", "to_coords", "dropoff_coords"],
    }),
  };
}

export function formatMapCoords(point, digits = 5) {
  if (!point) return "";
  return `${Number(point.lat).toFixed(digits)}, ${Number(point.lng).toFixed(digits)}`;
}

export function mapsUrlForPoint(point) {
  if (!point) return null;
  const lat = Number(point.lat);
  const lng = Number(point.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  // يفتح التوجيه إلى نقطة اللقاء — يعمل على الموبايل والكمبيوتر
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

/** رابط عرض الموقع (بدون مسار) */
export function mapsViewUrlForPoint(point) {
  if (!point) return null;
  const lat = Number(point.lat);
  const lng = Number(point.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

/** نص رسالة شات لموقع لقاء */
export function locationChatMessage(point, label = "موقع اللقاء") {
  const url = mapsUrlForPoint(point);
  if (!url) return "";
  return `📍 ${label}: ${url}`;
}

function validPoint(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function safeDecode(text) {
  let cur = String(text ?? "");
  for (let i = 0; i < 2; i += 1) {
    try {
      const next = decodeURIComponent(cur.replace(/\+/g, " "));
      if (next === cur) break;
      cur = next;
    } catch {
      break;
    }
  }
  return cur;
}

/** إزالة علامات RTL/صفرية من لصق الموبايل */
export function sanitizeMapsPaste(raw) {
  return String(raw ?? "")
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .trim();
}

/** أول لينك خرائط داخل نص مشاركة من الموبايل */
export function extractMapsUrlFromText(raw) {
  const text = sanitizeMapsPaste(raw);
  const m = text.match(
    /(?:https?:\/\/)?(?:maps\.app\.goo\.gl\/[^\s<>"']+|goo\.gl\/maps\/[^\s<>"']+|share\.google\/[^\s<>"']+|(?:www\.)?google\.[^\s/]+\/maps[^\s<>"']*|maps\.google\.[^\s<>"']+|maps\.apple\.com\/[^\s<>"']+)/i,
  );
  if (!m) return null;
  let url = m[0].replace(/[),.;!?]+$/g, "");
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url;
}

/**
 * يستخرج إحداثيات من لينك خرائط أو نص "lat,lng".
 * يدعم مشاركة الموبايل: maps.app.goo.gl (بعد الفك)، Google، Apple، geo:، وOpenStreetMap.
 */
export function parseCoordsFromMapsInput(raw) {
  if (raw == null) return null;
  let text = safeDecode(sanitizeMapsPaste(raw));
  if (!text) return null;

  // مشاركة فيها أكثر من سطر — جرّب كل سطر
  if (text.includes("\n")) {
    for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
      const fromLine = parseCoordsFromMapsInput(line);
      if (fromLine) return fromLine;
    }
  }

  const embeddedUrl = extractMapsUrlFromText(text);
  if (embeddedUrl && embeddedUrl !== text) {
    const fromUrl = parseCoordsFromMapsInput(embeddedUrl);
    if (fromUrl) return fromUrl;
  }

  const plain = text.match(/^(-?\d+(?:\.\d+)?)\s*[,،]\s*(-?\d+(?:\.\d+)?)$/);
  if (plain) {
    return validPoint(Number(plain[1]), Number(plain[2]));
  }

  const geo = text.match(/^geo:(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i);
  if (geo) {
    return validPoint(Number(geo[1]), Number(geo[2]));
  }

  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i,
    /!8m2!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i,
    /[?&#](?:q|query|destination|ll|coordinate|center)=(-?\d+(?:\.\d+)?)\s*[, ،%2C]+\s*(-?\d+(?:\.\d+)?)/i,
    /[?&#]cp=(-?\d+(?:\.\d+)?)~(-?\d+(?:\.\d+)?)/i,
    /@(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/,
    /\/maps\/(?:place|search|dir)\/[^/]*?(-?\d+(?:\.\d+)?)\s*,\s*\+?(-?\d+(?:\.\d+)?)/i,
    /\/maps\/(?:place|search|dir)\/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i,
    /[?&]mlat=(-?\d+(?:\.\d+)?)[^#]*[?&]mlon=(-?\d+(?:\.\d+)?)/i,
    /[?&]lat=(-?\d+(?:\.\d+)?)[^#]*[?&](?:lon|lng)=(-?\d+(?:\.\d+)?)/i,
    /(?:apple\.maps\.|maps\.apple\.)[^?\s]*[?&](?:ll|coordinate)=(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i,
    /[?&]daddr=(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i,
    /[?&]viewpoint=(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i,
  ];

  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const point = validPoint(Number(m[1]), Number(m[2]));
      if (point) return point;
    }
  }

  // آخر محاولة: أي زوج إحداثيات معقول داخل النص/اللينك
  const loose = [...text.matchAll(/(-?\d{1,2}\.\d{3,})\s*[, ،]\s*(-?\d{1,3}\.\d{3,})/g)];
  for (const m of loose) {
    const point = validPoint(Number(m[1]), Number(m[2]));
    if (point) return point;
  }

  return null;
}

/** هل النص يبدو لينك خرائط مختصر يحتاج فتح على السيرفر؟ */
export function looksLikeShortMapsLink(raw) {
  const t = extractMapsUrlFromText(raw) || sanitizeMapsPaste(raw);
  return /(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/|share\.google\/|maps\.google\.com\/maps\?cid=)/i.test(t);
}

/** اسم مكان من نص المشاركة (سطر بدون لينك) — للبحث بالاسم لو فك اللينك فشل */
export function extractPlaceNameFromShare(raw) {
  const text = sanitizeMapsPaste(raw);
  if (!text) return null;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    if (/^https?:\/\//i.test(line) || looksLikeShortMapsLink(line)) continue;
    if (parseCoordsFromMapsInput(line)) continue;
    if (line.length < 2 || line.length > 120) continue;
    return line;
  }
  return null;
}
