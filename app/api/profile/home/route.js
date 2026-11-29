import { NextResponse } from 'next/server';
import { createClient } from '../../../../utils/supabase/server';
import { createAdminClient } from '../../../../utils/supabase/admin';
import { rateLimit } from '../../../../utils/rateLimit';
import { ensureCity } from '../../../../utils/places';

// Sets the signed-in user's home city for the concert map, or clears it
// (geonameId: null) to go back to the most visited city. The city is
// checked with GeoNames and stored like any other (utils/places.js).
export async function POST(request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  const admin = createAdminClient();
  const limited = await rateLimit(admin, 'homeCity', user.id);
  if (limited) return limited;

  const { geonameId } = await request.json().catch(() => ({}));
  let cityId = null;
  if (geonameId != null) {
    try {
      const city = await ensureCity(admin, geonameId);
      if (!city) return NextResponse.json({ error: 'Unknown city' }, { status: 400 });
      cityId = city.geoname_id;
    } catch (err) {
      console.error('home city lookup failed:', err);
      return NextResponse.json({ error: 'City lookup failed' }, { status: 502 });
    }
  }

  const { error } = await admin.from('profiles').update({ home_city_id: cityId }).eq('id', user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
