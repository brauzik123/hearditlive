// One-time: stores Spotify's artist list (songs.credits, migration 0029) for
// songs that need it for Completed songs: heard songs that are a feature,
// on a joint album (the same track in two artists' catalogs),
// or a guest's copy whose title names the catalog's own artist ("Moth To A
// Flame (with The Weeknd)" under The Weeknd). Catalogs downloaded from now
// on store credits by themselves; this only covers what's already stored.
//
// Gentle on Spotify: one track every 2 seconds, and it stops at the first
// "slow down" (setting the app-wide pause the app itself respects).
//
// Run from the project folder: node scripts/backfill-credits.mjs [--dry-run] [--limit=N]
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

for (const line of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i)] ??= line.slice(i + 1);
}
const dryRun = process.argv.includes('--dry-run');
const limit = Number(process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1]) || Infinity;
const PACE_MS = 2000;
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

async function all(makeQuery) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await makeQuery().order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
async function allIn(makeQuery, column, values, size = 100) {
  const out = [];
  for (let i = 0; i < values.length; i += size) out.push(...(await all(() => makeQuery().in(column, values.slice(i, i + size)))));
  return out;
}

// Same matching as utils/normalize.js, kept simple: the song's title
// without guests and version tags.
const VARIANT = 'live|remix|remaster(ed)?|acoustic|demo|edit|mono|stereo|sped up|slowed|chopped|chop ?not ?slop|screwed|instrumental|radio edit|extended|explicit|clean|bonus( track)?';
const songKey = (name) =>
  (name ?? '')
    .toLowerCase()
    .replace(/\s+\|.*$/, '')
    .replace(/[([](feat|ft|with)\.?\s[^)\]]*[)\]]/g, '')
    .replace(new RegExp(`[(\\[](\\d{4}\\s)?(${VARIANT})[^)\\]]*[)\\]]`, 'g'), '')
    .replace(new RegExp(`\\s[-–—]\\s*(\\d{4}\\s)?(${VARIANT}).*`, 'g'), '')
    .replace(/\s(feat\.|ft\.|featuring)\s.*$/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const words = (text) => ` ${(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
const creditText = (title) =>
  [...(title ?? '').matchAll(/[([]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[)\]]/gi)].map((m) => m[1]).join(', ');

const { error: noColumn } = await db.from('songs').select('credits').limit(1);
if (noColumn) {
  console.log('songs.credits is missing: apply migration 0029 first (npx supabase db push).');
  process.exit(1);
}

const { data: status } = await db.from('service_status').select('blocked_until').eq('service', 'spotify').maybeSingle();
if (status?.blocked_until && new Date(status.blocked_until) > new Date()) {
  console.log(`Spotify is paused until ${status.blocked_until}; try after that.`);
  process.exit(0);
}

// Everything anyone has heard, and every artist on those shows.
const entries = await all(() => db.from('concert_entries').select('id, artist_id, entry_co_artists(artist_id)').eq('entry_type', 'attended'));
const rows = await allIn(() => db.from('entry_setlist').select('id, song_name, guest_artist_id'), 'entry_id', entries.map((e) => e.id));
const heard = new Set(rows.map((r) => songKey(r.song_name)));
const artistIds = [...new Set([...entries.flatMap((e) => [e.artist_id, ...e.entry_co_artists.map((c) => c.artist_id)]), ...rows.map((r) => r.guest_artist_id)].filter(Boolean))];
const artists = await allIn(() => db.from('artists').select('id, name'), 'id', artistIds);
const nameOf = new Map(artists.map((a) => [a.id, a.name]));

const songs = await allIn(
  () => db.from('songs').select('id, artist_id, name, is_feature, spotify_track_id, credits').not('spotify_track_id', 'is', null).is('credits', null),
  'artist_id',
  artistIds,
  10
);
// The same Spotify track in two artists' catalogs: a joint album
// ("Ghostface Killers" on 21 Savage, Offset & Metro Boomin's Without
// Warning), where the title alone can't say who's on it.
const catalogsPerTrack = new Map();
for (const s of songs) catalogsPerTrack.set(s.spotify_track_id, (catalogsPerTrack.get(s.spotify_track_id) ?? 0) + 1);
const needed = songs.filter(
  (s) =>
    heard.has(songKey(s.name)) &&
    (s.is_feature ||
      catalogsPerTrack.get(s.spotify_track_id) > 1 ||
      words(creditText(s.name)).includes(words(nameOf.get(s.artist_id))))
);
// One lookup per track; every stored copy of it gets the answer.
const copies = new Map();
for (const s of needed) copies.set(s.spotify_track_id, [...(copies.get(s.spotify_track_id) ?? []), s]);
const todo = [...copies.values()].map((group) => ({ ...group[0], ids: group.map((s) => s.id) }));
todo.splice(limit);
console.log(`${todo.length} songs to look up, about ${Math.ceil((todo.length * PACE_MS) / 60000)} min${dryRun ? ' (dry run: nothing is fetched or saved)' : ''}`);
if (dryRun) {
  for (const s of todo.slice(0, 20)) console.log(`  ${nameOf.get(s.artist_id)}: ${s.name}`);
  process.exit(0);
}

const basic = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64');
const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
  method: 'POST',
  headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
  body: 'grant_type=client_credentials',
});
const { access_token: token } = await tokenRes.json();

// A one-track single is stored under its release's id, not the track's (the
// sync skips a request that way; see tracksOf in utils/catalogSync.js), so
// an id can be either. Features are nearly always such singles: ask for a
// release first there, a track first otherwise, and the other on a 404.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class SlowDown extends Error {}
async function spotify(path) {
  const res = await fetch(`https://api.spotify.com/v1/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 429) {
    const wait = Number(res.headers.get('Retry-After') ?? '60');
    await db.from('service_status').upsert({ service: 'spotify', blocked_until: new Date(Date.now() + wait * 1000).toISOString() });
    throw new SlowDown(`retry after ${wait}s`);
  }
  return res.ok ? res.json() : null;
}
async function artistsOf(song) {
  const asTrack = async () => (await spotify(`tracks/${song.spotify_track_id}`))?.artists;
  const asRelease = async () => {
    const release = await spotify(`albums/${song.spotify_track_id}`);
    return release && (release.tracks?.items?.length === 1 ? release.tracks.items[0].artists : release.artists);
  };
  const [first, second] = song.is_feature ? [asRelease, asTrack] : [asTrack, asRelease];
  const found = await first();
  if (found) return found;
  await sleep(PACE_MS);
  return second();
}

let saved = 0;
let solo = 0;
let missing = 0;
for (const [i, song] of todo.entries()) {
  let found;
  try {
    found = await artistsOf(song);
  } catch (err) {
    if (!(err instanceof SlowDown)) throw err;
    console.log(`Spotify asked to slow down (${err.message}). Stopped after ${i} of ${todo.length}; run again later to finish.`);
    break;
  }
  if (found) {
    const credits = found.map((a) => a.name).filter(Boolean);
    if (credits.length > 1) {
      const { error } = await db.from('songs').update({ credits }).in('id', song.ids);
      if (error) {
        console.log(`Could not save (${error.message}). Is migration 0029 applied?`);
        break;
      }
      saved += 1;
    } else {
      solo += 1;
    }
  } else {
    missing += 1;
    console.log(`  not on Spotify any more: ${nameOf.get(song.artist_id)}: ${song.name}`);
  }
  if ((i + 1) % 25 === 0) console.log(`  ${i + 1}/${todo.length}`);
  await sleep(PACE_MS);
}
console.log(
  `Done: ${saved} songs got their artist list${solo ? `, ${solo} turned out to be solo` : ''}${missing ? `, ${missing} not found` : ''}.`
);
