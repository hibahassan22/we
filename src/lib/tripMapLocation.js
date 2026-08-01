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
  return `https://www.google.com/maps?q=${point.lat},${point.lng}`;
}
