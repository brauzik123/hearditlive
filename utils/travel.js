import { outingKey } from './outings';

// Where your shows were: cities with coordinates (GeoNames, see
// utils/places.js), a home city to measure from, and how far music took you.
//
// entries: attended shows with { id, festival_id, event_date, venue_id,
// venues(cities(geoname_id, name_en, name_pl, country_code, lat, lng)) }.

const cityOf = (entry) => {
  const city = entry.venues?.cities;
  return city && city.lat != null && city.lng != null ? city : null;
};

// One point per city, with how many outings were there (a festival's sets
// are one visit), most visited first.
export function cityPoints(entries) {
  const byCity = new Map();
  for (const entry of entries) {
    const city = cityOf(entry);
    if (!city) continue;
    if (!byCity.has(city.geoname_id)) byCity.set(city.geoname_id, { ...city, outings: new Set(), sets: 0 });
    const point = byCity.get(city.geoname_id);
    point.outings.add(outingKey(entry));
    point.sets += 1;
  }
  return [...byCity.values()]
    .map(({ outings, ...point }) => ({ ...point, visits: outings.size }))
    .sort((a, b) => b.visits - a.visits || b.sets - a.sets || a.name_en.localeCompare(b.name_en));
}

// The city you picked as home (a cities row), or else your most visited.
export function homeCity(points, chosen = null) {
  if (chosen?.lat != null && chosen?.lng != null) return chosen;
  return points[0] ?? null;
}

// The map's points with home among them, even if no show was there yet
// (you live somewhere you haven't seen a concert): it gets no visits.
export function withHome(points, home) {
  if (!home || points.some((p) => p.geoname_id === home.geoname_id)) return points;
  return [...points, { ...home, visits: 0, sets: 0 }];
}

// Great-circle distance in km.
export function distanceKm(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Every outing away from home as a round trip from home, in a straight
// line (so: at least this far). Shows at home count as 0.
export function travelStats(entries, home) {
  if (!home) return { km: 0, furthest: null, away: 0 };
  const trips = new Map(); // outing -> city
  for (const entry of entries) {
    const city = cityOf(entry);
    if (city && !trips.has(outingKey(entry))) trips.set(outingKey(entry), city);
  }
  let km = 0;
  let away = 0;
  let furthest = null;
  for (const city of trips.values()) {
    const d = distanceKm(home, city);
    if (city.geoname_id === home.geoname_id || d < 1) continue;
    km += 2 * d;
    away += 1;
    if (!furthest || d > furthest.km) furthest = { city, km: d };
  }
  return { km: Math.round(km), furthest: furthest && { ...furthest, km: Math.round(furthest.km) }, away };
}

// A country code as its flag emoji ("PL" becomes the Polish flag).
export function flagOf(countryCode) {
  if (!/^[A-Z]{2}$/i.test(countryCode ?? '')) return '';
  return String.fromCodePoint(...[...countryCode.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
