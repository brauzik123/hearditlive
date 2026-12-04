import { closeSongKey, normalizeSongName } from './normalize';
import { fetchAll, fetchAllIn } from './fetchAll';
import { checked } from './checked';
import { VARIANT_RELEASE, isVariantRelease } from './releases';
import { songCountsFor } from './showArtists';
import { refreshPlan } from './catalogRefresh';

// Data for the Songs section, for any user — your own (/songs) or someone
// else's (/u/[username]/songs). Queries run with the *viewer's* session, so
// the database only returns entries the viewer may see: someone's
// friends-only or private concerts simply don't count toward what you see.

// Joint shows (several billed artists, see utils/showArtists.js) count for
// each of them, but each song only for the artist it belongs to — so a
// solo song of one doesn't land on the other's page, and totals elsewhere
// (Stats) never double.
const ENTRY_ARTISTS = 'id, artist_id, entry_co_artists(artist_id, position)';
const ROW_FIELDS = 'entry_id, song_name, artist_id, guest_artist_id';

function billedIdsOf(entry) {
  const rest = [...(entry.entry_co_artists ?? [])].sort((a, b) => a.position - b.position).map((c) => c.artist_id);
  return [entry.artist_id, ...rest].filter(Boolean);
}

// Every artist has hundreds of songs, so they're fetched ten artists per
// request, in parallel: 2–3× faster than paging through 1000 at a time.
const ARTISTS_PER_REQUEST = 10;

// Normalized names of songs the sync placed on each artist's releases.
async function catalogKeys(supabase, artistIds) {
  const rows = await fetchAllIn(
    () => supabase.from('songs').select('artist_id, name, is_feature').not('spotify_track_id', 'is', null),
    'artist_id',
    artistIds,
    ARTISTS_PER_REQUEST
  );
  const any = new Map(); // every real song, features included
  const own = new Map(); // the artist's own releases (what % is out of)
  for (const row of rows) {
    const key = normalizeSongName(row.name);
    if (!any.has(row.artist_id)) any.set(row.artist_id, new Set());
    any.get(row.artist_id).add(key);
    if (!row.is_feature) {
      if (!own.has(row.artist_id)) own.set(row.artist_id, new Set());
      own.get(row.artist_id).add(key);
    }
  }
  return { any, own };
}

// Whether a setlist row counts for artistId, given the show's billed ids.
function creditedTo(row, artistId, billedIds, anyKeys) {
  const key = normalizeSongName(row.song_name);
  return songCountsFor(
    { ownerId: row.artist_id, guestId: row.guest_artist_id, inCatalog: (id) => anyKeys.get(id)?.has(key) ?? false },
    artistId,
    billedIds
  );
}

// The user's attended shows billed to artistId, and the setlist rows that
// count for that artist. Also used by the background sync, so it only looks
// up songs that are really this artist's.
export async function creditedSetlistRows(supabase, userId, artistId) {
  const all = await fetchAll(() =>
    supabase.from('concert_entries').select(ENTRY_ARTISTS).eq('user_id', userId).eq('entry_type', 'attended')
  );
  const billedByEntry = new Map(all.map((e) => [e.id, billedIdsOf(e)]));
  const billedEntryIds = all.filter((e) => billedByEntry.get(e.id).includes(artistId)).map((e) => e.id);
  const otherEntryIds = all.filter((e) => !billedByEntry.get(e.id).includes(artistId)).map((e) => e.id);
  const [billedRows, guestRows] = await Promise.all([
    fetchAllIn(() => supabase.from('entry_setlist').select(ROW_FIELDS), 'entry_id', billedEntryIds),
    // Songs they joined as a guest at other people's shows.
    fetchAllIn(
      () => supabase.from('entry_setlist').select(ROW_FIELDS).eq('guest_artist_id', artistId),
      'entry_id',
      otherEntryIds
    ),
  ]);
  const rows = [...billedRows, ...guestRows];
  const involved = [
    ...new Set(rows.flatMap((row) => [...billedByEntry.get(row.entry_id), row.guest_artist_id]).filter(Boolean)),
  ];
  const { any } = involved.length > 1 ? await catalogKeys(supabase, involved) : { any: new Map() };
  const credited = rows
    .filter((row) => creditedTo(row, artistId, billedByEntry.get(row.entry_id), any))
    .map((row) => ({ ...row, asGuest: !billedByEntry.get(row.entry_id).includes(artistId) }));
  return {
    entryCount: new Set([...billedEntryIds, ...credited.map((row) => row.entry_id)]).size,
    rows: credited,
  };
}

// Grid of every artist the user has heard live, with coverage stats.
export async function getSongsOverview(supabase, userId) {
  const entries = await fetchAll(() =>
    supabase
      .from('concert_entries')
      .select(
        'id, artist_id, artists!concert_entries_artist_id_fkey(id, name, image_url, catalog_synced_at), entry_co_artists(artist_id, position, artists(id, name, image_url, catalog_synced_at))'
      )
      .eq('user_id', userId)
      .eq('entry_type', 'attended')
      .not('artist_id', 'is', null)
  );

  const artistsById = new Map();
  const billedByEntry = new Map();
  entries.forEach((e) => {
    if (e.artists) artistsById.set(e.artist_id, e.artists);
    (e.entry_co_artists ?? []).forEach((c) => c.artists && artistsById.set(c.artist_id, c.artists));
    billedByEntry.set(e.id, billedIdsOf(e));
  });

  // The billed artists are known now, so their catalogs (the slowest part)
  // load alongside the setlists instead of after them.
  const [setlistRows, { data: exclusionRows }, billedCatalogs] = await Promise.all([
    fetchAllIn(() => supabase.from('entry_setlist').select(ROW_FIELDS), 'entry_id', entries.map((e) => e.id)),
    supabase.from('song_count_exclusions').select('artist_id, song_name').eq('user_id', userId).then(checked),
    catalogKeys(supabase, [...artistsById.keys()]),
  ]);
  const excluded = new Set((exclusionRows ?? []).map((r) => `${r.artist_id}::${r.song_name}`));

  // Guests heard at your shows count as artists you've heard live too.
  const guestIds = [...new Set(setlistRows.map((r) => r.guest_artist_id).filter((id) => id && !artistsById.has(id)))];
  let guestCatalogs = { any: new Map(), own: new Map() };
  if (guestIds.length) {
    const [{ data: guests }, catalogs] = await Promise.all([
      supabase.from('artists').select('id, name, image_url, catalog_synced_at').in('id', guestIds).then(checked),
      catalogKeys(supabase, guestIds),
    ]);
    (guests ?? []).forEach((g) => artistsById.set(g.id, g));
    guestCatalogs = catalogs;
  }
  const any = new Map([...billedCatalogs.any, ...guestCatalogs.any]);
  const own = new Map([...billedCatalogs.own, ...guestCatalogs.own]);

  const artists = Array.from(artistsById.values());

  const namesByArtist = new Map();
  setlistRows.forEach((row) => {
    const billed = billedByEntry.get(row.entry_id) ?? [];
    const candidates = row.guest_artist_id && !billed.includes(row.guest_artist_id) ? [...billed, row.guest_artist_id] : billed;
    for (const artistId of candidates) {
      if (excluded.has(`${artistId}::${row.song_name}`) || !creditedTo(row, artistId, billed, any)) continue;
      if (!namesByArtist.has(artistId)) namesByArtist.set(artistId, []);
      namesByArtist.get(artistId).push(row.song_name);
    }
  });

  return artists
    .map((artist) => {
      const names = namesByArtist.get(artist.id) ?? [];
      const catalogSet = own.get(artist.id) ?? new Set();
      // Same near-spelling match as the artist page (see getArtistSongs).
      const distinctNormalized = new Set(
        names.map(normalizeSongName).map((key) => (catalogSet.has(key) ? key : closeSongKey(key, catalogSet) ?? key))
      );
      const catalogHeard = Array.from(distinctNormalized).filter((n) => catalogSet.has(n)).length;

      return {
        id: artist.id,
        name: artist.name,
        imageUrl: artist.image_url,
        totalHeard: names.length,
        distinctHeard: distinctNormalized.size,
        catalogTotal: catalogSet.size,
        pct: catalogSet.size > 0 ? Math.round((catalogHeard / catalogSet.size) * 100) : null,
        needsSync: !artist.catalog_synced_at,
      };
    })
    .sort((a, b) => b.totalHeard - a.totalHeard);
}

// One artist's albums/singles/features/others for the user. Returns null
// when the artist doesn't exist or the user has no (visible) attended show.
export async function getArtistSongs(supabase, userId, artistId) {
  const [{ data: artist }, credited, { data: exclusionRows }, catalogSongs, { data: albumRows }] = await Promise.all([
    supabase.from('artists').select('*').eq('id', artistId).maybeSingle().then(checked),
    creditedSetlistRows(supabase, userId, artistId),
    supabase.from('song_count_exclusions').select('song_name').eq('user_id', userId).eq('artist_id', artistId).then(checked),
    fetchAll(() =>
      supabase
        .from('songs')
        .select('id, name, album_id, spotify_track_id, is_feature, track_number')
        .eq('artist_id', artistId)
    ),
    supabase
      .from('albums')
      .select('id, name, image_url, release_date, total_tracks')
      .eq('artist_id', artistId)
      .eq('bucket', 'album')
      .order('release_date', { ascending: false })
      .then(checked),
  ]);
  if (!artist || !credited.entryCount) return null;
  const setlistRows = credited.rows;

  const excludedNames = new Set((exclusionRows ?? []).map((r) => r.song_name));

  const heardNamesRaw = (setlistRows ?? []).map((r) => r.song_name);
  // normalized -> { count, rawName, excluded, asGuest (only ever heard as a guest) }
  const heardCounts = new Map();
  setlistRows.forEach((row) => {
    const raw = row.song_name;
    const key = normalizeSongName(raw);
    if (!heardCounts.has(key)) heardCounts.set(key, { count: 0, rawName: raw, excluded: excludedNames.has(raw), asGuest: true });
    const heard = heardCounts.get(key);
    heard.count += 1;
    if (!row.asGuest) heard.asGuest = false;
  });

  // Setlists misspell titles ("ANOTHA LATE NIGHT" for "ANOTHA LATE NITE"):
  // a heard title matching nothing exactly joins the catalog title spelled
  // almost the same, if there's exactly one.
  const catalogKeys = new Set(
    (catalogSongs ?? []).filter((s) => s.album_id || s.spotify_track_id).map((s) => normalizeSongName(s.name))
  );
  for (const [key, heard] of [...heardCounts]) {
    if (catalogKeys.has(key)) continue;
    const close = closeSongKey(key, catalogKeys);
    if (!close) continue;
    const existing = heardCounts.get(close);
    if (existing) {
      existing.count += heard.count;
      existing.asGuest = existing.asGuest && heard.asGuest;
    } else {
      heardCounts.set(close, heard);
    }
    heardCounts.delete(key);
  }

  // No blocking sync here — ArtistSongsView kicks off the sync (+ per-song
  // resolution) in the background and refreshes once it's done.
  const distinctHeardNames = Array.from(new Set(heardNamesRaw));
  const knownNormalized = new Set((catalogSongs ?? []).map((s) => normalizeSongName(s.name)));
  // A due monthly "anything new?" check counts too, so opening an artist
  // keeps their catalog current (1 Spotify request unless something came out).
  const needsSync =
    refreshPlan(artist) !== 'skip' ||
    !artist.groups_checked_at ||
    distinctHeardNames.some((name) => !knownNormalized.has(normalizeSongName(name)));

  const songsByAlbum = new Map();
  const singles = [];
  const features = [];
  const matchedNormalized = new Set();

  // Album tracks first, so a song that's on an album is shown there and not
  // again as a single or feature (older lookups can have saved it twice).
  // Albums of remixes or chopped/instrumental versions are never shown, even
  // if an older sync stored one, and neither is an album of nothing but
  // chopped copies under a plain name ("CHOPTANE"), which would otherwise
  // claim the original album's songs.
  const storedTracks = new Map();
  (catalogSongs ?? []).forEach((song) => {
    if (song.album_id) storedTracks.set(song.album_id, [...(storedTracks.get(song.album_id) ?? []), song]);
  });
  const shownAlbums = (albumRows ?? []).filter(
    (album) => !VARIANT_RELEASE.test(album.name) && !isVariantRelease(storedTracks.get(album.id) ?? [])
  );
  const albumDate = new Map(shownAlbums.map((album) => [album.id, album.release_date ?? '9999']));
  // Oldest album first, then everything else: a heard song counts once, on
  // the release it first came out on, never again on a later remix or
  // compilation that happens to carry it too.
  const albumFirst = [...(catalogSongs ?? [])]
    .filter((song) => !song.album_id || albumDate.has(song.album_id))
    .sort((a, b) => (a.album_id ? 0 : 1) - (b.album_id ? 0 : 1) || (albumDate.get(a.album_id) ?? '').localeCompare(albumDate.get(b.album_id) ?? ''));
  albumFirst.forEach((song) => {
    const key = normalizeSongName(song.name);
    const heard = matchedNormalized.has(key) ? null : heardCounts.get(key);
    const entry = {
      name: song.name,
      heard: !!heard,
      count: heard?.count ?? 0,
      asGuest: !!heard?.asGuest,
      trackNumber: song.track_number,
    };
    // Only songs placed in a real bucket count as matched. Rows the sync
    // saved as "looked up, not on Spotify" (no album, no track id) are
    // placeholders — those heard songs belong in Others.
    if (song.album_id) {
      if (!songsByAlbum.has(song.album_id)) songsByAlbum.set(song.album_id, []);
      songsByAlbum.get(song.album_id).push(entry);
      if (heard) matchedNormalized.add(key);
    } else if (song.is_feature) {
      if (heard && !matchedNormalized.has(key)) {
        features.push(entry);
        matchedNormalized.add(key);
      }
    } else if (song.spotify_track_id) {
      if (heard && !matchedNormalized.has(key)) {
        singles.push(entry);
        matchedNormalized.add(key);
      }
    }
  });

  // Bands the artist is in (Quavo → Migos): heard songs that aren't the
  // artist's own but are in a band's catalog go under that band.
  const { data: groupLinks } = checked(
    await supabase.from('artist_groups').select('group_id').eq('artist_id', artistId)
  );
  const groupIds = (groupLinks ?? []).map((g) => g.group_id);
  const groups = [];
  if (groupIds.length) {
    const unmatched = [...heardCounts.keys()].filter((key) => !matchedNormalized.has(key));
    const [{ data: groupArtists }, groupSongs] = await Promise.all([
      supabase.from('artists').select('id, name, image_url').in('id', groupIds),
      unmatched.length
        ? fetchAllIn(
            () =>
              supabase
                .from('songs')
                .select('artist_id, name, album_id, albums(name, image_url, release_date)')
                .not('spotify_track_id', 'is', null),
            'artist_id',
            groupIds
          )
        : [],
    ]);
    const bandById = new Map((groupArtists ?? []).map((g) => [g.id, g]));
    // One tile per band album ("JACKBOYS 2", with the band's name under
    // it), so a song isn't shown under a band whose name happens to be an
    // album's too (JACKBOYS the band vs. JACKBOYS the 2019 album). Songs the
    // band put out on no album share a tile named after the band.
    const tiles = new Map();
    const unmatchedSet = new Set(unmatched);
    for (const song of groupSongs ?? []) {
      const key = normalizeSongName(song.name);
      if (!unmatchedSet.has(key)) continue;
      const band = bandById.get(song.artist_id);
      if (!band) continue;
      unmatchedSet.delete(key); // first band to claim a song keeps it
      matchedNormalized.add(key);
      const tileId = `${band.id}:${song.album_id ?? 'none'}`;
      if (!tiles.has(tileId)) {
        tiles.set(tileId, {
          id: tileId,
          name: song.albums?.name ?? band.name,
          band: band.name,
          imageUrl: song.albums?.image_url ?? band.image_url,
          releaseDate: song.albums?.release_date ?? null,
          songs: [],
        });
      }
      const heard = heardCounts.get(key);
      tiles.get(tileId).songs.push({ name: heard.rawName, heard: true, count: heard.count });
    }
    // Band by band, oldest album first.
    const bandOrder = new Map((groupArtists ?? []).map((g, i) => [g.id, i]));
    for (const tile of [...tiles.values()].sort(
      (a, b) =>
        bandOrder.get(a.id.split(':')[0]) - bandOrder.get(b.id.split(':')[0]) ||
        (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999')
    )) {
      groups.push({ ...tile, songs: tile.songs.sort((a, b) => b.count - a.count) });
    }
  }

  const others = Array.from(heardCounts.entries())
    .filter(([key]) => !matchedNormalized.has(key))
    .map(([, v]) => ({ name: v.rawName, count: v.count, excluded: v.excluded, asGuest: v.asGuest }));

  const albums = shownAlbums.map((album) => ({
    id: album.id,
    name: album.name,
    imageUrl: album.image_url,
    releaseDate: album.release_date,
    songs: (songsByAlbum.get(album.id) ?? []).sort((a, b) => (a.trackNumber ?? 0) - (b.trackNumber ?? 0)),
  }));

  return {
    artist: { id: artist.id, name: artist.name, imageUrl: artist.image_url },
    albums,
    singles: singles.sort((a, b) => b.count - a.count),
    features: features.sort((a, b) => b.count - a.count),
    bands: groups,
    others: others.sort((a, b) => b.count - a.count),
    needsSync,
    // No discography yet (first sync pending, or Spotify unavailable):
    // everything heard sits in Others until it arrives.
    catalogMissing: !artist.catalog_synced_at,
  };
}
