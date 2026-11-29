import { fetchAll, fetchAllIn } from './fetchAll';
import { billedArtists } from './showArtists';
import { completedSongs, umbrellaCredits } from './completedSongs';

// Loads what utils/completedSongs.js needs for one user, with the viewer's
// session (so only shows they may see count).

// Titles that name guests. Filtered in the database: an artist has hundreds
// of songs and only a few are collaborations.
const HAS_GUESTS = 'name.ilike.*feat*,name.ilike.*(with *,name.ilike.*[with *,name.ilike.* ft. *';

export async function getCompletedSongs(supabase, userId) {
  const entries = await fetchAll(() =>
    supabase
      .from('concert_entries')
      .select('id, event_date, artist_id, artists!concert_entries_artist_id_fkey(name), entry_co_artists(artist_id, position, artists(name))')
      .eq('user_id', userId)
      .eq('entry_type', 'attended')
  );
  const shows = entries.map((e) => ({ id: e.id, event_date: e.event_date, billed: billedArtists(e).filter((a) => a.id) }));

  const rows = await fetchAllIn(
    () => supabase.from('entry_setlist').select('id, entry_id, song_name, guest_artist_id, guest:artists!entry_setlist_guest_artist_id_fkey(name)'),
    'entry_id',
    shows.map((s) => s.id)
  );

  // Everyone you've seen: billed, or on stage as a guest.
  const names = new Map();
  for (const show of shows) for (const a of show.billed) names.set(a.id, a.name);
  for (const row of rows) if (row.guest_artist_id && row.guest?.name) names.set(row.guest_artist_id, row.guest.name);

  const [catalog, groups, choices] = await Promise.all([
    loadCollaborations(supabase, [...names.keys()]),
    loadBands(supabase, [...names.keys()]),
    loadChoices(supabase, userId),
  ]);
  return completedSongs({ shows, rows, catalog, names, groups, ignored: ignoredNames(catalog, choices) });
}

// Names that don't count as an artist: the automatic guess (a label listed
// over a crowd, see umbrellaCredits) with your own choices on top.
export function ignoredNames(catalog, choices) {
  const ignored = umbrellaCredits(catalog);
  for (const [key, counts] of choices) {
    if (counts) ignored.delete(key);
    else ignored.add(key);
  }
  return ignored;
}

// Bands with their whole lineup known (members_checked_at, migration 0030)
// that someone you've seen is in, or that you've seen themselves:
// [{ id, name, members: [{ id, name }] }]. None before that migration.
async function loadBands(supabase, artistIds) {
  try {
    const links = await groupLinks(supabase, 'artist_id', artistIds, 'artist_id, group_id');
    const bandIds = [...new Set([...links.map((l) => l.group_id), ...artistIds])];
    const bands = await fetchAllIn(
      () => supabase.from('artists').select('id, name').not('members_checked_at', 'is', null),
      'id',
      bandIds
    );
    if (!bands.length) return [];
    const members = await groupLinks(
      supabase,
      'group_id',
      bands.map((b) => b.id),
      'group_id, member:artists!artist_groups_artist_id_fkey(id, name)'
    );
    return bands.map((band) => ({
      ...band,
      members: members.filter((m) => m.group_id === band.id && m.member).map((m) => ({ id: m.member.id, name: m.member.name })),
    }));
  } catch {
    return [];
  }
}

// artist_groups rows for these ids. Not through fetchAll, which pages by an
// id column this table doesn't have; a few dozen links per artist at most,
// so batches of 100 ids stay far below the 1000-row cap.
async function groupLinks(supabase, column, ids, fields) {
  const batches = [];
  for (let i = 0; i < ids.length; i += 100) batches.push(ids.slice(i, i + 100));
  const results = await Promise.all(
    batches.map(async (batch) => {
      const { data, error } = await supabase.from('artist_groups').select(fields).in(column, batch);
      if (error) throw new Error(error.message);
      return data;
    })
  );
  return results.flat();
}

// Your "counts / doesn't count" choices: Map of name key -> counts. None
// before migration 0030.
async function loadChoices(supabase, userId) {
  const { data, error } = await supabase.from('credit_choices').select('name_key, counts').eq('user_id', userId);
  return new Map(error ? [] : (data ?? []).map((c) => [c.name_key, c.counts]));
}

// Songs with Spotify's credits stored (any copy, features included), plus
// own songs whose title names guests. Before migration 0029 there's no
// credits column: titles only.
async function loadCollaborations(supabase, artistIds) {
  const query = (fields, filter) => () =>
    supabase.from('songs').select(fields).not('spotify_track_id', 'is', null).or(filter);
  try {
    return await fetchAllIn(query('id, artist_id, name, is_feature, credits', `${HAS_GUESTS},credits.not.is.null`), 'artist_id', artistIds, 10);
  } catch {
    return fetchAllIn(query('id, artist_id, name, is_feature', HAS_GUESTS), 'artist_id', artistIds, 10);
  }
}
