import { fetchAll, fetchAllIn } from './fetchAll';

// A user's attended shows with what the poster and the map need: billed
// artists (utils/showArtists.js), the festival, and the venue's city with
// its coordinates. Read with the viewer's session, so only shows the viewer
// may see come back.
const FIELDS = `id, artist_id, is_support, festival_id, event_date, venue_id,
  artists!concert_entries_artist_id_fkey(name), entry_co_artists(artist_id, position, artists(name)),
  venues(name, city, city_id, cities(geoname_id, name_en, name_pl, country_code, lat, lng))`;

export function loadAttendedShows(supabase, userId) {
  return fetchAll(() => supabase.from('concert_entries').select(FIELDS).eq('user_id', userId).eq('entry_type', 'attended'));
}

// Songs per show, which breaks ties in the lineup (see utils/lineup.js).
export async function songCountsFor(supabase, entryIds) {
  const rows = await fetchAllIn(() => supabase.from('entry_setlist').select('id, entry_id'), 'entry_id', entryIds);
  const counts = new Map();
  for (const row of rows) counts.set(row.entry_id, (counts.get(row.entry_id) ?? 0) + 1);
  return counts;
}
