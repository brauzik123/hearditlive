import { normalizeSongName } from './normalize';

// "Completed" songs: a collaboration you've heard live from every artist on
// it. A song is one of an artist's own songs whose title names the others
// ("Rosary (feat. Travis Scott)", "Trance (with Travis Scott & Young Thug)").
// Each artist on it counts once you've heard the song at a show they were
// billed on, or while they were on stage as a guest. No Spotify needed: the
// catalog titles already name the guests.

// Words-only key for finding an artist's name inside a credit ("feat. Quavo
// & Offset" has "quavo" and "offset").
const words = (text) =>
  ` ${(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;

const SEPARATORS = /\s*(?:,|&|\+|\bx\b|\band\b|\bfeat\.?|\bft\.?|\bwith\b)\s*/i;

// The guest part of a title: "(feat. A & B)", "[with A & feat. B]", or an
// unbracketed "feat. A" at the end. Empty when the title names nobody.
export function creditText(title) {
  const parts = [];
  for (const m of (title ?? '').matchAll(/[([]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[)\]]/gi)) parts.push(m[1]);
  const bare = /\s(?:feat\.|ft\.|featuring)\s+(.+)$/i.exec((title ?? '').replace(/[([][^)\]]*[)\]]/g, ''));
  if (bare) parts.push(bare[1]);
  return parts.join(', ');
}

// Which known artists a credit names, and what's left over (artists you've
// never seen, so the song can't be completed yet). Matching known names
// first keeps "Tyler, The Creator" or "Simon & Garfunkel" whole.
//   known: [{ id, name }]
export function creditedArtists(credit, known) {
  let rest = words(credit);
  const found = [];
  // Longest names first, so "Lil Uzi Vert" wins over a "Lil Uzi".
  for (const artist of [...known].sort((a, b) => b.name.length - a.name.length)) {
    const name = words(artist.name);
    if (name.trim() && rest.includes(name)) {
      found.push(artist);
      rest = rest.replace(name, ' ');
    }
  }
  const unknown = credit
    .split(SEPARATORS)
    .map((part) => part.trim())
    .filter((part) => part && words(part).trim() && rest.includes(words(part)));
  return { found, unknown };
}

// shows: [{ id, event_date, billed: [{ id, name }] }]
// rows: setlist rows [{ entry_id, song_name, guest_artist_id }]
// catalog: own songs with a credit in the title [{ artist_id, name }]
// names: Map of artist id -> name, for everyone billed or on stage
// Returns songs heard from at least one of their artists:
//   [{ name, artists: [{ id, name, firstHeard }], missing: [names],
//      complete, sameNight }], completed first.
export function completedSongs({ shows, rows, catalog, names }) {
  const showById = new Map(shows.map((s) => [s.id, s]));
  const known = [...names].map(([id, name]) => ({ id, name }));

  // Every performance of every title: who was billed, who came on stage.
  const performances = new Map();
  for (const row of rows) {
    const show = showById.get(row.entry_id);
    if (!show) continue;
    const key = normalizeSongName(row.song_name);
    if (!key) continue;
    if (!performances.has(key)) performances.set(key, []);
    const onStage = new Set(show.billed.map((a) => a.id));
    if (row.guest_artist_id) onStage.add(row.guest_artist_id);
    performances.get(key).push({ date: show.event_date, onStage });
  }

  const knownByWords = new Map(known.map((a) => [words(a.name), a.id]));

  const results = new Map();
  for (const song of catalog) {
    const key = normalizeSongName(song.name);
    const heard = performances.get(key);
    if (!heard) continue;
    const people = song.credits?.length > 1 ? fromCredits(song, names, knownByWords) : fromTitle(song, names, known);
    if (!people) continue;
    const { ids, unseen } = people;

    // A performance only counts if one of the song's artists was there
    // (another act's song with the same title doesn't).
    const relevant = heard.filter((p) => ids.some((id) => p.onStage.has(id)));
    if (!relevant.length) continue;
    // A collaboration has at least two artists.
    if (ids.length + unseen.length < 2) continue;
    const artists = ids.map((id) => {
      const dates = relevant.filter((p) => p.onStage.has(id)).map((p) => p.date ?? '');
      return { id, name: names.get(id), firstHeard: dates.length ? dates.sort()[0] || null : undefined };
    });
    const missing = [...artists.filter((a) => a.firstHeard === undefined).map((a) => a.name), ...unseen];
    const result = {
      name: song.name,
      artists: artists.map((a) => ({ ...a, heard: a.firstHeard !== undefined, firstHeard: a.firstHeard ?? null })),
      missing,
      complete: missing.length === 0,
      // Everyone on it at one show (only for a song that's complete: an
      // artist you've never seen can't have been there).
      sameNight: missing.length === 0 && relevant.some((p) => ids.every((id) => p.onStage.has(id))),
    };
    // The same collaboration is in several artists' catalogs (the main
    // artist's, the guest's); keep one.
    // Shown under the fullest title: "RATHER LIE (with The Weeknd)" from
    // Carti's own copy rather than "RATHER LIE" from The Weeknd's.
    const dedupe = `${key}::${[...ids, ...unseen.map(words)].sort().join(',')}`;
    const kept = results.get(dedupe);
    if (!kept) results.set(dedupe, result);
    else if (result.name.length > kept.name.length) kept.name = result.name;
  }

  return [...results.values()].sort(
    (a, b) => Number(b.complete) - Number(a.complete) || completedOn(b).localeCompare(completedOn(a)) || a.name.localeCompare(b.name)
  );
}

// Who's on a song, from Spotify's credits (exact, main artist first): the
// ones you've seen as ids, the rest as names. Works for any copy of the
// song, including a guest's or a feature.
function fromCredits(song, names, knownByWords) {
  const own = words(names.get(song.artist_id));
  const ids = [];
  const unseen = [];
  for (const name of song.credits) {
    const id = words(name) === own ? song.artist_id : knownByWords.get(words(name));
    if (id) {
      if (!ids.includes(id)) ids.push(id);
    } else if (!unseen.includes(name)) {
      unseen.push(name);
    }
  }
  return { ids, unseen };
}

// Who's on a song, from its title alone (no credits stored yet): the
// catalog's artist plus whoever "feat."/"with" names. A feature, or a title
// naming the catalog's own artist ("Moth To A Flame (with The Weeknd)"
// under The Weeknd), is someone else's song whose main artist isn't named
// anywhere: skipped until its credits are stored.
function fromTitle(song, names, known) {
  if (song.is_feature) return null;
  const credit = creditText(song.name);
  if (!credit) return null;
  if (words(credit).includes(words(names.get(song.artist_id)))) return null;
  const { found, unknown } = creditedArtists(credit, known.filter((a) => a.id !== song.artist_id));
  return { ids: [song.artist_id, ...found.map((a) => a.id)], unseen: [...new Set(unknown)] };
}

// When the last artist on it was heard: that's when it was completed (or,
// for one still in progress, its latest progress).
const completedOn = (song) => song.artists.reduce((last, a) => (a.firstHeard && a.firstHeard > last ? a.firstHeard : last), '');

// Everyone on the song, including artists you've never seen.
export const artistCount = (song) => song.artists.length + song.missing.filter((name) => !song.artists.some((a) => a.name === name)).length;

export const COMPLETED_SORTS = ['artists', 'recent', 'name'];

export function sortCompleted(songs, sort) {
  const byRecent = (a, b) => completedOn(b).localeCompare(completedOn(a));
  const compare = {
    artists: (a, b) => artistCount(b) - artistCount(a) || byRecent(a, b) || a.name.localeCompare(b.name),
    recent: (a, b) => byRecent(a, b) || a.name.localeCompare(b.name),
    name: (a, b) => a.name.localeCompare(b.name),
  }[sort];
  return compare ? [...songs].sort(compare) : songs;
}

// status: 'complete', 'oneToGo' (exactly one artist missing) or 'progress'
// (anything not complete). artist: an artist name on the song, or null.
export function filterCompleted(songs, { status = 'complete', artist = null, sameNight = false } = {}) {
  return songs.filter(
    (song) =>
      (status === 'complete' ? song.complete : status === 'oneToGo' ? song.missing.length === 1 : !song.complete) &&
      (!artist || song.artists.some((a) => a.name === artist) || song.missing.includes(artist)) &&
      (!sameNight || song.sameNight)
  );
}

// Artists on these songs, most songs first, for the artist filter.
export function completedArtists(songs) {
  const counts = new Map();
  for (const song of songs) for (const a of song.artists) counts.set(a.name, (counts.get(a.name) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}
