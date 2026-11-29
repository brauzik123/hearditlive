import { billing, rankArtists } from './lineup';
import { countOutings, outingKey } from './outings';

// "Your year as a festival poster": the lineup for one year (or all time),
// billed like the lineup on Stats, plus the numbers for the small print.
//
// entries: attended shows with { id, artist_id, artists, entry_co_artists,
// is_support, event_date, festival_id, venue_id, venues(name, city,
// city_id, cities(country_code)) }.

// Years with at least one dated show, newest first.
export function posterYears(entries) {
  return [...new Set(entries.map((e) => e.event_date?.slice(0, 4)).filter(Boolean))].sort().reverse();
}

// year: '2026' etc., or 'all'.
export function posterData(entries, year, songCountByEntry = new Map()) {
  const shows = year === 'all' ? entries : entries.filter((e) => e.event_date?.slice(0, 4) === year);
  const dates = shows.map((e) => e.event_date).filter(Boolean).sort();
  const cityKey = (e) => e.venues?.city_id ?? e.venues?.city?.trim().toLowerCase() ?? null;

  // Venues by visits (outings, so a festival's 9 sets are one visit).
  const venueVisits = new Map();
  for (const e of shows) {
    const name = e.venues?.name;
    if (!name) continue;
    if (!venueVisits.has(name)) venueVisits.set(name, new Set());
    venueVisits.get(name).add(outingKey(e));
  }
  const venues = [...venueVisits]
    .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))
    .map(([name]) => name);

  return {
    year,
    rows: billing(rankArtists(shows, songCountByEntry)),
    sets: shows.length,
    outings: countOutings(shows),
    cities: new Set(shows.map(cityKey).filter(Boolean)).size,
    countries: new Set(shows.map((e) => e.venues?.cities?.country_code).filter(Boolean)).size,
    firstDate: dates[0] ?? null,
    lastDate: dates.at(-1) ?? null,
    venues,
  };
}

// Big Shoulders in capitals is condensed, but wide letters (D, O, N, W) come
// close to half an em each (measured on rendered posters), so plan for that.
const EM_PER_CHAR = 0.5;
const textWidth = (text, size) => text.length * EM_PER_CHAR * size;

// Type size so a line of text fits the width, within limits.
export function fitFontSize(text, { max, min, width }) {
  const size = Math.floor(width / (Math.max(text.length, 1) * EM_PER_CHAR));
  return Math.max(min, Math.min(max, size));
}

// The lineup as poster lines. Each billing row (see utils/lineup.js) starts
// at its tier's size, shrunk if its longest name wouldn't fit the width,
// and is packed into lines; separator dots then only ever sit between two
// names on the same line. If everything together is taller than `height`,
// all sizes shrink by the same factor until it fits.
//   tiers: [{ max, rowGap }] per tier; returns [{ tier, size, names }].
export function layoutLineup(rows, { width, height, tiers, sectionGap }) {
  const pack = (scale) => {
    const lines = [];
    for (const row of rows) {
      const longest = row.artists.reduce((a, b) => (b.name.length > a.length ? b.name : a), '');
      const size = Math.floor(Math.min(tiers[row.tier].max * scale, width / (Math.max(longest.length, 1) * EM_PER_CHAR)));
      const separator = size * 0.9; // gap, dot, gap
      let line = null;
      for (const { name } of row.artists) {
        const w = textWidth(name, size);
        if (line && line.width + separator + w <= width) {
          line.names.push(name);
          line.width += separator + w;
        } else {
          line = { tier: row.tier, size, names: [name], width: w };
          lines.push(line);
        }
      }
    }
    const tall = lines.reduce((sum, l) => sum + l.size, 0) +
      lines.reduce((sum, l, i) => sum + (i === 0 ? 0 : l.tier === lines[i - 1].tier ? tiers[l.tier].rowGap : sectionGap), 0);
    return { lines, tall };
  };

  let scale = 1;
  let result = pack(scale);
  for (let i = 0; i < 12 && result.tall > height; i++) {
    scale *= Math.max(0.6, (height / result.tall) * 0.98);
    result = pack(scale);
  }
  return result.lines.map(({ tier, size, names }) => ({ tier, size, names }));
}
