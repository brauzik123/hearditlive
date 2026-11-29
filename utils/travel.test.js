import { describe, expect, it } from 'vitest';
import { cityPoints, distanceKm, flagOf, homeCity, travelStats, withHome } from './travel';

const WARSAW = { geoname_id: 756135, name_en: 'Warsaw', country_code: 'PL', lat: 52.2298, lng: 21.0118 };
const KRAKOW = { geoname_id: 3094802, name_en: 'Krakow', country_code: 'PL', lat: 50.0614, lng: 19.9366 };
const GDYNIA = { geoname_id: 3099424, name_en: 'Gdynia', country_code: 'PL', lat: 54.5189, lng: 18.5319 };

let n = 0;
const show = (city, extra = {}) => {
  n += 1;
  return { id: `e${n}`, venue_id: `v-${city?.name_en}`, event_date: `2026-01-${String(n).padStart(2, '0')}`, venues: { cities: city }, ...extra };
};

describe('distanceKm', () => {
  it('measures Warsaw to Krakow at about 250 km', () => {
    expect(distanceKm(WARSAW, KRAKOW)).toBeGreaterThan(245);
    expect(distanceKm(WARSAW, KRAKOW)).toBeLessThan(260);
    expect(distanceKm(WARSAW, WARSAW)).toBe(0);
  });
});

describe('cityPoints', () => {
  it('counts a festival once per city, not once per set', () => {
    const opener = (day) => show(GDYNIA, { festival_id: 'opener', event_date: `2026-07-0${day}` });
    const points = cityPoints([show(WARSAW), show(WARSAW), opener(1), opener(2), opener(3), show({ ...KRAKOW, lat: null })]);
    expect(points.map((p) => [p.name_en, p.visits, p.sets])).toEqual([
      ['Warsaw', 2, 2],
      ['Gdynia', 1, 3],
    ]);
  });

  it('makes the most visited city home', () => {
    expect(homeCity(cityPoints([show(KRAKOW), show(WARSAW), show(WARSAW)])).name_en).toBe('Warsaw');
    expect(homeCity([])).toBeNull();
  });

  it('uses the home you picked instead', () => {
    const points = cityPoints([show(KRAKOW), show(WARSAW), show(WARSAW)]);
    expect(homeCity(points, GDYNIA).name_en).toBe('Gdynia');
    // A city without coordinates can't be measured from.
    expect(homeCity(points, { ...GDYNIA, lat: null }).name_en).toBe('Warsaw');
  });

  it('puts a picked home on the map even with no shows there', () => {
    const points = cityPoints([show(WARSAW)]);
    expect(withHome(points, GDYNIA).map((p) => [p.name_en, p.visits])).toEqual([
      ['Warsaw', 1],
      ['Gdynia', 0],
    ]);
    expect(withHome(points, WARSAW)).toBe(points);
    expect(withHome(points, null)).toBe(points);
  });
});

describe('travelStats', () => {
  it('adds a round trip for every outing away from home', () => {
    const entries = [show(WARSAW), show(KRAKOW), show(KRAKOW), show(GDYNIA, { festival_id: 'o' }), show(GDYNIA, { festival_id: 'o' })];
    const stats = travelStats(entries, WARSAW);
    const krakow = distanceKm(WARSAW, KRAKOW);
    const gdynia = distanceKm(WARSAW, GDYNIA);
    expect(stats.away).toBe(3);
    expect(stats.km).toBe(Math.round(2 * (2 * krakow + gdynia)));
    expect(stats.furthest.city.name_en).toBe('Gdynia');
  });

  it('is zero without a home', () => {
    expect(travelStats([show(KRAKOW)], null)).toEqual({ km: 0, furthest: null, away: 0 });
  });
});

describe('flagOf', () => {
  it('turns a country code into its flag', () => {
    expect(flagOf('PL')).toBe('\u{1F1F5}\u{1F1F1}');
    expect(flagOf('gb')).toBe('\u{1F1EC}\u{1F1E7}');
    expect(flagOf(null)).toBe('');
  });
});
