import { describe, expect, it } from 'vitest';
import { fitFontSize, layoutLineup, posterData, posterYears } from './poster';

const show = (name, date, { venue = 'Torwar', city = 1, country = 'PL' } = {}) => ({
  id: `${name}-${date}`,
  artist_id: name,
  artists: { name },
  entry_co_artists: [],
  is_support: false,
  event_date: date,
  festival_id: null,
  venue_id: `venue-${venue}`,
  venues: { name: venue, city_id: city, cities: { country_code: country } },
});

const entries = [
  show('Travis Scott', '2026-07-02', { venue: 'Stadion', city: 2 }),
  show('Travis Scott', '2026-07-03', { venue: 'Stadion', city: 2 }),
  show('Don Toliver', '2026-03-01'),
  show('Radiohead', '2025-06-01', { venue: 'Forest National', city: 3, country: 'BE' }),
];

describe('posterYears', () => {
  it('lists the years with shows, newest first', () => {
    expect(posterYears([...entries, show('X', null)])).toEqual(['2026', '2025']);
  });
});

describe('posterData', () => {
  it('bills one year, most-seen artist headlining', () => {
    const poster = posterData(entries, '2026');
    expect(poster.rows[0].artists.map((a) => a.name)).toEqual(['Travis Scott']);
    expect(poster.rows[1].artists.map((a) => a.name)).toEqual(['Don Toliver']);
    expect(poster).toMatchObject({ sets: 3, outings: 3, cities: 2, countries: 1, firstDate: '2026-03-01', lastDate: '2026-07-03' });
    expect(poster.venues).toEqual(['Stadion', 'Torwar']);
  });

  it('covers everything for all time', () => {
    expect(posterData(entries, 'all')).toMatchObject({ sets: 4, cities: 3, countries: 2, firstDate: '2025-06-01' });
  });

  it('is empty for a year without shows', () => {
    expect(posterData(entries, '2019')).toMatchObject({ rows: [], sets: 0, firstDate: null });
  });
});

describe('fitFontSize', () => {
  it('shrinks long names to fit, within limits', () => {
    expect(fitFontSize('Tezzus', { max: 160, min: 60, width: 960 })).toBe(160);
    expect(fitFontSize('Florence and The Machine', { max: 160, min: 60, width: 960 })).toBe(80);
    expect(fitFontSize('A'.repeat(100), { max: 160, min: 60, width: 960 })).toBe(60);
  });
});

describe('layoutLineup', () => {
  const TIERS = [
    { max: 190, rowGap: 10 },
    { max: 104, rowGap: 8 },
    { max: 72, rowGap: 6 },
    { max: 52, rowGap: 4 },
  ];
  const rows = (...tiers) => tiers.map((names, tier) => ({ tier, artists: names.map((name) => ({ name })) }));
  const options = { width: 900, height: 1000, tiers: TIERS, sectionGap: 34 };

  it('packs a row into lines that fit the width, never starting with a dot', () => {
    const lines = layoutLineup(rows(['Don Toliver'], ['JID', 'diamond*', 'Tezzus']), options);
    expect(lines[0]).toMatchObject({ tier: 0, names: ['Don Toliver'] });
    expect(lines[0].size).toBe(163); // "Don Toliver" shrunk from the headliner's 190 to fit 900px
    // Billing order is kept; each line is a run of whole names.
    expect(lines.slice(1).flatMap((l) => l.names)).toEqual(['JID', 'diamond*', 'Tezzus']);
    expect(lines.slice(1).every((l) => l.tier === 1)).toBe(true);
  });

  it('wraps a row that is too wide onto more lines', () => {
    const lines = layoutLineup(rows([], ['Mick Jenkins', 'The Weeknd', 'J. Cole', 'Kenny Mason', 'Freddie Gibbs']).slice(1), options);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      const width = line.names.reduce((w, n) => w + n.length * 0.5 * line.size, 0) + (line.names.length - 1) * line.size * 0.9;
      expect(width).toBeLessThanOrEqual(900);
    }
  });

  it('shrinks everything evenly when the lineup is too tall', () => {
    const many = rows(['Headliner'], ['Second One', 'Second Two', 'Second Three'], Array(5).fill('Third Act Name'), Array(8).fill('Fourth Act Name'));
    const roomy = layoutLineup(many, { ...options, height: 5000 });
    const tight = layoutLineup(many, { ...options, height: 700 });
    const tall = (lines) => lines.reduce((sum, l) => sum + l.size, 0) + (lines.length - 1) * 10;
    expect(tall(tight)).toBeLessThanOrEqual(700);
    expect(tight[0].size).toBeLessThan(roomy[0].size);
  });
});
