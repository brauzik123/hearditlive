import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { createClient } from '../../../utils/supabase/server';
import { getI18n } from '../../../i18n/server';
import { loadAttendedShows } from '../../../utils/attendedShows';
import { cityPoints, flagOf, homeCity, travelStats, withHome } from '../../../utils/travel';
import { createAdminClient } from '../../../utils/supabase/admin';
import ShowsMap from '../../../components/ShowsMap';
import HomePicker from './_components/HomePicker';

// The home you picked, if any. Private (no select grant on the column, see
// migration 0028), so it's read with the server's key, for you only. Before
// that migration, or if the city has no coordinates, there's simply none.
async function loadChosenHome(userId) {
  const admin = createAdminClient();
  const { data: profile } = await admin.from('profiles').select('home_city_id').eq('id', userId).maybeSingle();
  if (!profile?.home_city_id) return null;
  const { data: city } = await admin.from('cities').select('*').eq('geoname_id', profile.home_city_id).maybeSingle();
  return city ?? null;
}

// Where your shows were: the map, how far you've travelled for music, and
// every city with its visits.
export default async function MapPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [{ t, locale }, shows, chosenHome] = await Promise.all([
    getI18n(),
    loadAttendedShows(supabase, user.id),
    loadChosenHome(user.id),
  ]);

  const nameOf = (city) => (locale === 'pl' ? city.name_pl : null) ?? city.name_en;
  const points = cityPoints(shows).map((p) => ({ ...p, label: nameOf(p) }));
  const home = homeCity(points, chosenHome);
  const homeLabel = home ? { geoname_id: home.geoname_id, label: nameOf(home) } : null;
  const mapPoints = withHome(points, home && { ...home, label: nameOf(home) });
  const travel = travelStats(shows, home);
  const countries = [...new Set(points.map((p) => p.country_code).filter(Boolean))];
  const countryName = new Intl.DisplayNames([locale], { type: 'region' });
  const km = (n) => n.toLocaleString(locale);

  const summary = [
    { value: points.length, label: t('stats.citiesLabel', { count: points.length }) },
    { value: countries.length, label: t('poster.countries', { count: countries.length }) },
    { value: km(travel.km), label: t('map.kmTravelled') },
  ];

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-6 md:py-10">
      <Link href="/stats" className="flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft size={16} /> {t('nav.stats')}
      </Link>
      <div>
        <h1 className="marquee text-5xl">{t('map.title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('map.subtitle')}</p>
      </div>

      {points.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-5 py-8 text-center text-sm text-muted">{t('map.empty')}</p>
      ) : (
        <>
          <ShowsMap points={mapPoints} home={home} label={t('map.alt', { count: points.length })} />
          <HomePicker
            cities={points.map((p) => ({ geoname_id: p.geoname_id, label: p.label }))}
            home={homeLabel}
            chosen={!!chosenHome}
          />

          <dl className="grid grid-cols-3 gap-3">
            {summary.map((s) => (
              <div key={s.label} className="flex flex-col items-center rounded-xl border border-border px-2 py-4 text-center">
                <dd className="marquee text-4xl text-brand">{s.value}</dd>
                <dt className="text-xs text-muted">{s.label}</dt>
              </div>
            ))}
          </dl>
          <p className="-mt-4 text-xs text-muted">
            {t('map.kmHint', { home: nameOf(home) })}
            {travel.furthest && <> {t('map.furthest', { city: nameOf(travel.furthest.city), km: km(travel.furthest.km) })}</>}
          </p>

          <section className="flex flex-col gap-3">
            <h2 className="marquee text-3xl">{t('map.countries')}</h2>
            <p className="flex flex-wrap gap-2">
              {countries.map((code) => (
                <span key={code} className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm">
                  <span aria-hidden="true">{flagOf(code)}</span> {countryName.of(code)}
                </span>
              ))}
            </p>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="marquee text-3xl">{t('map.cities')}</h2>
            <ul className="flex flex-col">
              {points.map((p) => (
                <li key={p.geoname_id} className="flex items-baseline justify-between gap-3 border-b border-border py-2.5 last:border-b-0">
                  <span className="truncate">
                    <span aria-hidden="true">{flagOf(p.country_code)}</span> {p.label}
                    {p.geoname_id === home?.geoname_id && <span className="ml-2 text-xs text-brand">{t('map.home')}</span>}
                  </span>
                  <span className="shrink-0 text-sm text-muted">{t('stats.visits', { count: p.visits })}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
