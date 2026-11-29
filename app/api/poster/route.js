import { NextResponse } from 'next/server';
import { createClient } from '../../../utils/supabase/server';
import { getI18n } from '../../../i18n/server';
import { loadAttendedShows, songCountsFor } from '../../../utils/attendedShows';
import { posterData } from '../../../utils/poster';
import { renderPoster } from './render';

// Your year (or all time) as a festival poster, a PNG the size of a phone
// story. GET /api/poster?year=2026 (or year=all). Your own shows only.
export async function GET(request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const year = request.nextUrl.searchParams.get('year') ?? 'all';
  if (year !== 'all' && !/^\d{4}$/.test(year)) return NextResponse.json({ error: 'Bad year' }, { status: 400 });

  const [{ t, locale }, { data: profile }, shows] = await Promise.all([
    getI18n(),
    supabase.from('profiles').select('username').eq('id', user.id).single(),
    loadAttendedShows(supabase, user.id),
  ]);
  const poster = posterData(shows, year, await songCountsFor(supabase, shows.map((s) => s.id)));
  const name = profile?.username ?? '';

  const image = await renderPoster({ poster, name, t, locale });
  image.headers.set('Cache-Control', 'private, no-store');
  return image;
}
