import {
  parseCoordsFromMapsInput,
  sanitizeMapsPaste,
  extractMapsUrlFromText,
} from "./tripMapLocation.js";

function pointFromExpandPayload(data) {
  if (!data || typeof data !== "object") return null;
  if (data.ok === false) return null;
  if (data.point?.lat != null && data.point?.lng != null) {
    const lat = Number(data.point.lat);
    const lng = Number(data.point.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }
  if (data.finalUrl) {
    return parseCoordsFromMapsInput(data.finalUrl);
  }
  return null;
}

async function expandViaLocalApi(raw) {
  const cleaned = sanitizeMapsPaste(raw);
  if (!cleaned) return null;
  const urlOnly = extractMapsUrlFromText(cleaned) || cleaned;
  const candidates = [cleaned, urlOnly].filter(
    (v, i, arr) => v && arr.indexOf(v) === i,
  );

  for (const candidate of candidates) {
    // POST أولاً — أكثر ثباتاً مع النصوص الطويلة / العربية
    try {
      const res = await fetch("/api/admin/maps/expand", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: candidate }),
      });
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await res.json().catch(() => null);
        const point = pointFromExpandPayload(data);
        if (point) return point;
      }
    } catch {
      /* try GET */
    }

    try {
      const res = await fetch(
        `/api/admin/maps/expand?url=${encodeURIComponent(candidate)}`,
        { headers: { Accept: "application/json" } },
      );
      const ct = res.headers.get("content-type") || "";
      if (!ct.includes("application/json")) continue;
      const data = await res.json().catch(() => null);
      const point = pointFromExpandPayload(data);
      if (point) return point;
    } catch {
      /* try next candidate */
    }
  }
  return null;
}

async function expandViaProxyFetch(url) {
  const endpoints = [
    `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`,
    `https://corsproxy.io/?${encodeURIComponent(url)}`,
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        headers: { Accept: "application/json, text/plain, */*" },
      });
      if (!res.ok) continue;
      const text = await res.text();
      let contents = text;
      let resolvedUrl = "";
      try {
        const json = JSON.parse(text);
        contents = String(json.contents ?? json.data ?? text);
        resolvedUrl = String(json.status?.url || json.url || json.resolved_url || "");
      } catch {
        /* raw */
      }

      for (const candidate of [resolvedUrl, contents]) {
        const point = parseCoordsFromMapsInput(candidate);
        if (point) return point;
      }

      const embedded = String(contents).match(
        /https?:\/\/(?:www\.)?google\.[^\s"'<>]+\/maps[^\s"'<>]+/i,
      );
      if (embedded?.[0]) {
        const point = parseCoordsFromMapsInput(embedded[0].replace(/&amp;/g, "&"));
        if (point) return point;
      }
    } catch {
      /* try next */
    }
  }
  return null;
}

async function expandViaUnshorten(url) {
  const endpoints = [
    `https://unshorten.me/json/${encodeURIComponent(url)}`,
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        headers: { Accept: "application/json, text/plain, */*" },
      });
      if (!res.ok) continue;
      const text = await res.text();
      let resolved = "";
      try {
        const json = JSON.parse(text);
        resolved = String(json.resolved_url || json.destination || json.url || "");
      } catch {
        const m = text.match(/resolved_url\s*:\s*(\S+)/i);
        resolved = m ? m[1] : "";
      }
      if (!resolved) continue;
      const point = parseCoordsFromMapsInput(resolved);
      if (point) return point;
    } catch {
      /* try next */
    }
  }
  return null;
}

/**
 * يفك لينك maps.app.goo.gl / share.google ويعيد {lat,lng}.
 */
export async function expandShortMapsLink(raw) {
  const text = sanitizeMapsPaste(raw);
  if (!text) return null;

  const direct = parseCoordsFromMapsInput(text);
  if (direct) return direct;

  const local = await expandViaLocalApi(text);
  if (local) return local;

  const urlOnly = extractMapsUrlFromText(text);
  if (urlOnly) {
    const viaProxy = await expandViaProxyFetch(urlOnly);
    if (viaProxy) return viaProxy;
    const viaUnshorten = await expandViaUnshorten(urlOnly);
    if (viaUnshorten) return viaUnshorten;
  }

  return null;
}
