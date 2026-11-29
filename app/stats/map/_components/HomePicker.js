'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Home, Loader2, Search } from 'lucide-react';
import { useI18n } from '../../../../i18n/client';

// "Home: Warsaw · Change". Pick one of your show cities, search any city,
// or go back to your most visited one. The map redraws from the server.
//   cities: your show cities [{ geoname_id, label }]; home: the current
//   home { geoname_id, label }; chosen: whether it was picked (not automatic).
export default function HomePicker({ cities, home, chosen }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/cities/search?q=${encodeURIComponent(q)}&lang=${locale}`);
        const data = await res.json();
        if (!cancelled) setResults(data.cities ?? []);
      } catch {
        if (!cancelled) setResults([]);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, locale]);

  const save = async (geonameId) => {
    setSaving(true);
    setFailed(false);
    try {
      const res = await fetch('/api/profile/home', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geonameId }),
      });
      if (!res.ok) throw new Error();
      setOpen(false);
      setQuery('');
      router.refresh();
    } catch {
      setFailed(true);
    }
    setSaving(false);
  };

  const chip = (active) =>
    `rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-50 ${
      active ? 'border-brand bg-brand font-semibold text-brand-foreground' : 'border-border text-muted hover:text-foreground'
    }`;

  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Home size={15} className="text-brand" />
        <span>
          {t('map.homeIs', { city: home.label })}
          {!chosen && <span className="text-muted"> {t('map.homeAuto')}</span>}
        </span>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="font-medium text-brand">
          {t('map.changeHome')}
        </button>
        {saving && <Loader2 size={14} className="animate-spin text-muted" aria-label={t('common.loading')} />}
      </p>

      {open && (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3">
          <div className="flex flex-wrap gap-2">
            {cities.map((city) => (
              <button
                key={city.geoname_id}
                type="button"
                disabled={saving}
                onClick={() => save(city.geoname_id)}
                aria-pressed={city.geoname_id === home.geoname_id}
                className={chip(city.geoname_id === home.geoname_id)}
              >
                {city.label}
              </button>
            ))}
            {chosen && (
              <button type="button" disabled={saving} onClick={() => save(null)} className={chip(false)}>
                {t('map.homeReset')}
              </button>
            )}
          </div>
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" size={16} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('map.homeSearch')}
              aria-label={t('map.homeSearch')}
              className="field rounded-full pl-10"
            />
          </div>
          {query.trim().length >= 2 && results.length > 0 && (
            <ul className="flex flex-col">
              {results.map((city) => (
                <li key={city.geonameId}>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => save(city.geonameId)}
                    className="w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-surface-light disabled:opacity-50"
                  >
                    <span className="font-medium">{city.name}</span>
                    <span className="text-muted">{[city.region, city.country].filter(Boolean).map((part) => `, ${part}`).join('')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {failed && <p className="text-sm text-danger">{t('map.homeFailed')}</p>}
        </div>
      )}
    </div>
  );
}
