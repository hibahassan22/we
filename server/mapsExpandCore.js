/**
 * منطق فك لينكات الخرائط — مشترك بين admin-api و Vite middleware.
 */
import {
  parseCoordsFromMapsInput,
  looksLikeShortMapsLink,
  extractMapsUrlFromText,
} from "../src/lib/tripMapLocation.js";

const MAX_HOPS = 14;
/** Desktop UA — Mobile UA يرجّع intent:// وبيكسر Node fetch */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

const ALLOWED_HOST =
  /(?:^|\.)(?:google(?:apis)?\.com|goo\.gl|g\.co|maps\.app\.goo\.gl|share\.google|google\.[a-z.]+|maps\.google\.[a-z.]+|apple\.com|app\.goo\.gl)$/i;

export function sanitizeMapsPaste(raw) {
  return String(raw ?? "")
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .trim();
}

export function extractUrlCandidate(raw) {
  const text = sanitizeMapsPaste(raw);
  if (!text) return "";
  const fromHelper = extractMapsUrlFromText(text);
  if (fromHelper) return fromHelper.replace(/[),.;!?]+$/g, "");
  const m = text.match(
    /(?:https?:\/\/)?(?:maps\.app\.goo\.gl\/\S+|goo\.gl\/maps\/\S+|share\.google\/\S+|g\.co\/\S+)/i,
  );
  if (m) {
    const u = m[0].replace(/[),.;!?]+$/g, "");
    return /^https?:\/\//i.test(u) ? u : `https://${u}`;
  }
  const any = text.match(/https?:\/\/[^\s<>"']+/i);
  return (any ? any[0] : text).replace(/[),.;!?]+$/g, "");
}

function isAllowedMapsHost(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return ALLOWED_HOST.test(host);
  } catch {
    return false;
  }
}

function decodeHtmlEntities(s) {
  return String(s ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&#x2f;/gi, "/")
    .replace(/&#47;/g, "/")
    .replace(/\\u003d/g, "=")
    .replace(/\\u0026/g, "&")
    .replace(/\\\//g, "/");
}

function pointFromText(text) {
  if (!text) return null;
  return parseCoordsFromMapsInput(decodeHtmlEntities(text));
}

/** intent://... → https fallback (لينك مشاركة أندرويد) */
export function resolveRedirectLocation(loc, baseUrl) {
  if (!loc) return null;
  const raw = String(loc).trim();

  if (/^intent:/i.test(raw)) {
    const fallback = raw.match(/S\.browser_fallback_url=([^;]+)/i);
    if (fallback?.[1]) {
      try {
        return decodeURIComponent(fallback[1]);
      } catch {
        /* ignore */
      }
    }
    const hostPath = raw.match(/^intent:\/\/([^#?]+)/i);
    const scheme = raw.match(/;scheme=([a-z0-9+.-]+)/i)?.[1] || "https";
    if (hostPath?.[1] && /^https?$/i.test(scheme)) {
      return `${scheme}://${hostPath[1]}`;
    }
    return null;
  }

  if (!/^https?:\/\//i.test(raw) && !/^\/\//.test(raw)) {
    // schemes أخرى غير مدعومة
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
  }

  try {
    return new URL(raw, baseUrl).href;
  } catch {
    return null;
  }
}

function extractMapsUrlsFromHtml(html) {
  if (!html) return [];
  const decoded = decodeHtmlEntities(html);
  const out = [];
  const patterns = [
    /https?:\\\/\\\/(?:www\.)?google\.[^"'\\\s]+\\\/maps[^"'\\\s]*/gi,
    /https?:\/\/(?:www\.)?google\.[^\s"'<>]+\/maps[^\s"'<>]*/gi,
    /https?:\/\/maps\.app\.goo\.gl\/[^\s"'<>]+/gi,
    /"(?:_?link|url|destination|continue)"\s*:\s*"(https?:[^"]+)"/gi,
  ];
  for (const re of patterns) {
    for (const m of decoded.matchAll(re)) {
      const raw = (m[1] || m[0] || "").replace(/\\\//g, "/");
      if (raw) out.push(raw);
    }
  }
  return out;
}

function pickFromBody(html) {
  if (!html) return { point: null, nextUrl: null };

  const jsLoc =
    html.match(/window\.location\s*=\s*["']([^"']+)["']/i)
    || html.match(/location\.replace\(\s*["']([^"']+)["']/i)
    || html.match(/location\.href\s*=\s*["']([^"']+)["']/i);
  if (jsLoc?.[1]) {
    return { point: null, nextUrl: decodeHtmlEntities(jsLoc[1]) };
  }

  const meta =
    html.match(/http-equiv=["']refresh["'][^>]*content=["'][^"']*url=([^"']+)/i)
    || html.match(/content=["'][^"']*url=([^"']+)["'][^>]*http-equiv=["']refresh["']/i);
  if (meta?.[1]) {
    return { point: null, nextUrl: decodeHtmlEntities(meta[1]) };
  }

  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)/i);
  if (canonical?.[1] && /maps|google|goo\.gl|apple|share\.google/i.test(canonical[1])) {
    return { point: null, nextUrl: decodeHtmlEntities(canonical[1]) };
  }

  for (const embedded of extractMapsUrlsFromHtml(html)) {
    const point = pointFromText(embedded);
    if (point) return { point, nextUrl: null };
    if (/maps\.app\.goo\.gl|goo\.gl\/maps|share\.google|google\.[^/]+\/maps/i.test(embedded)) {
      return { point: null, nextUrl: embedded };
    }
  }

  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i,
    /@(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/,
    /\[null,null,(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\]/,
    /"lat"\s*:\s*(-?\d+(?:\.\d+)?)[^}]{0,120}"lng"\s*:\s*(-?\d+(?:\.\d+)?)/i,
    /"latitude"\s*:\s*(-?\d+(?:\.\d+)?)[^}]{0,120}"longitude"\s*:\s*(-?\d+(?:\.\d+)?)/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { point: { lat, lng }, nextUrl: null };
    }
  }
  return { point: null, nextUrl: null };
}

function resolveContinueParam(urlStr) {
  try {
    const u = new URL(urlStr);
    const cont = u.searchParams.get("continue") || u.searchParams.get("q");
    if (!cont) return null;
    const decoded = decodeURIComponent(cont);
    if (/^https?:\/\//i.test(decoded)) return decoded;
  } catch {
    /* ignore */
  }
  return null;
}

/** اسم مكان من لينك الخرائط النهائي (لما مفيش @lat,lng) */
export function extractPlaceQueryFromMapsUrl(urlStr) {
  if (!urlStr) return null;
  try {
    const u = new URL(urlStr);
    const q = u.searchParams.get("q") || u.searchParams.get("query");
    if (q) {
      const decoded = decodeURIComponent(q.replace(/\+/g, " ")).trim();
      if (decoded && !/^-?\d+(?:\.\d+)?\s*[, ،]/.test(decoded)) return decoded;
    }
    const place = u.pathname.match(/\/(?:maps\/)?place\/([^/]+)/i);
    if (place?.[1]) {
      let name = decodeURIComponent(place[1].replace(/\+/g, " "));
      name = name.split("@")[0].replace(/,\s*$/, "").trim();
      if (name.length >= 2) return name;
    }
  } catch {
    /* ignore */
  }
  return null;
}

async function nominatimOnce(q) {
  const query = String(q ?? "").trim();
  if (query.length < 3) return null;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "DrivoAdminMapsExpand/1.0",
          "Accept-Language": "ar,en",
        },
        signal: AbortSignal.timeout(12000),
      },
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || !data[0]) return null;
    const lat = Number(data[0].lat);
    const lng = Number(data[0].lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}

function buildGeocodeVariants(name) {
  const raw = String(name ?? "").trim();
  if (!raw) return [];
  const out = [];
  const add = (s) => {
    const t = String(s ?? "").trim();
    if (t.length >= 3 && !out.includes(t)) out.push(t);
  };

  add(raw);
  // 8G9M MRR → 8G9M+MRR (Open Location Code)
  add(raw.replace(/^([23456789CFGHJMPQRVWX]{4,})\s+([23456789CFGHJMPQRVWX]{2,})\b/i, "$1+$2"));
  // شيل كود الموقع من أول الاسم
  add(raw.replace(/^[23456789CFGHJMPQRVWX]{4,}[+\s][23456789CFGHJMPQRVWX]{2,}\s*/i, ""));

  const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
  for (let i = 0; i < parts.length; i += 1) {
    add(parts.slice(i).join(", "));
  }
  // آخر قطعتين (مدينة / منطقة)
  if (parts.length >= 2) add(parts.slice(-2).join(", "));
  if (parts.length >= 1) add(parts[parts.length - 1]);

  return out.slice(0, 8);
}

async function geocodePlaceName(name) {
  for (const q of buildGeocodeVariants(name)) {
    const point = await nominatimOnce(q);
    if (point) return point;
  }
  return null;
}

async function fetchOnce(url, redirectMode) {
  return fetch(url, {
    method: "GET",
    redirect: redirectMode,
    headers: {
      "User-Agent": UA,
      Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      "Accept-Language": "ar,en;q=0.9",
    },
  });
}

async function followRedirects(startUrl) {
  let url = startUrl;
  let lastBody = "";

  for (let hop = 0; hop < MAX_HOPS; hop += 1) {
    if (!isAllowedMapsHost(url)) {
      const cont = resolveContinueParam(url);
      if (cont && isAllowedMapsHost(cont)) {
        url = cont;
        continue;
      }
      throw new Error("لينك غير مسموح");
    }

    let res;
    try {
      res = await fetchOnce(url, "manual");
    } catch {
      break;
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      const next = resolveRedirectLocation(loc, url);
      if (!next) break;
      url = next;
      const hopPoint = pointFromText(url);
      if (hopPoint) {
        return { finalUrl: url, body: lastBody, point: hopPoint };
      }
      const cont = resolveContinueParam(url);
      if (cont && isAllowedMapsHost(cont)) {
        url = cont;
      }
      continue;
    }

    lastBody = await res.text().catch(() => "");
    const fromUrl = pointFromText(url);
    if (fromUrl) {
      return { finalUrl: url, body: lastBody, point: fromUrl };
    }

    const { point, nextUrl } = pickFromBody(lastBody);
    if (point) {
      return { finalUrl: url, body: lastBody, point };
    }
    if (nextUrl) {
      const resolved = resolveRedirectLocation(nextUrl, url);
      if (resolved) {
        url = resolved;
        continue;
      }
    }
    break;
  }

  // fallback: follow تلقائي
  try {
    const res = await fetchOnce(startUrl, "follow");
    const finalUrl = res.url || startUrl;
    const body = await res.text().catch(() => "");
    const point =
      pointFromText(finalUrl)
      || pickFromBody(body).point
      || extractMapsUrlsFromHtml(body).map(pointFromText).find(Boolean)
      || null;
    return { finalUrl, body: body || lastBody, point };
  } catch {
    /* keep manual result */
  }

  return { finalUrl: url, body: lastBody, point: null };
}

/** @returns {Promise<{ ok: true, point: {lat:number,lng:number}, finalUrl: string, source: string } | { ok: false, status: number, message: string, finalUrl?: string }>} */
export async function expandMapsInput(raw) {
  const cleaned = sanitizeMapsPaste(raw);
  if (!cleaned) {
    return { ok: false, status: 400, message: "url مطلوب" };
  }

  const linePoint = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => parseCoordsFromMapsInput(l))
    .find(Boolean);
  if (linePoint) {
    return { ok: true, point: linePoint, finalUrl: cleaned, source: "paste-line" };
  }

  const candidate = extractUrlCandidate(cleaned);
  let point = parseCoordsFromMapsInput(candidate);
  if (point) {
    return { ok: true, point, finalUrl: candidate, source: "direct" };
  }

  const absolute = /^https?:\/\//i.test(candidate)
    ? candidate
    : `https://${candidate.replace(/^\/\//, "")}`;

  if (!isAllowedMapsHost(absolute) && !looksLikeShortMapsLink(absolute)) {
    point = parseCoordsFromMapsInput(absolute);
    if (point) return { ok: true, point, finalUrl: absolute, source: "direct" };
    return { ok: false, status: 400, message: "اللينك مش لينك خرائط معروف" };
  }

  try {
    const { finalUrl, body, point: expandedPoint } = await followRedirects(absolute);
    point =
      expandedPoint
      || parseCoordsFromMapsInput(finalUrl)
      || pickFromBody(body).point
      || extractMapsUrlsFromHtml(body).map(pointFromText).find(Boolean)
      || null;

    if (!point) {
      const placeName =
        extractPlaceQueryFromMapsUrl(finalUrl)
        || extractPlaceQueryFromMapsUrl(absolute)
        || null;
      if (placeName) {
        const geo = await geocodePlaceName(placeName);
        if (geo) {
          return { ok: true, point: geo, finalUrl, source: "geocode", placeName };
        }
      }
      return {
        ok: false,
        status: 422,
        finalUrl,
        message: "تعذر استخراج الإحداثيات من اللينك",
      };
    }

    return { ok: true, point, finalUrl, source: "expand" };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      message: err?.message || "فشل فك اللينك",
    };
  }
}
