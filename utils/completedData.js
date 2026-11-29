import { fetchAll, fetchAllIn } from './fetchAll';
import { billedArtists } from './showArtists';
import { completedSongs } from './completedSongs';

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

  const catalog = await fetchAllIn(
    () =>
      supabase
        .from('songs')
        .select('id, artist_id, name')
        .eq('is_feature', false)
        .not('spotify_track_id', 'is', null)
        .or(HAS_GUESTS),
    'artist_id',
    [...names.keys()],
    10
  );

  return completedSongs({ shows, rows, catalog, names });
}
