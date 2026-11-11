'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Search, List, Image as ImageIcon, Star, Loader2, Music2, ChevronDown, Check, RotateCw, Tent } from 'lucide-react';
import { createClient } from '../../utils/supabase/client';
import { useI18n } from '../../i18n/client';
import TicketStub from '../../components/TicketStub';
import { formatRating } from '../../utils/rating';
import { billedName } from '../../utils/showArtists';
import { summarizeFestivals } from '../../utils/festivals';
import { hasAnyTag, tagNamesOf } from '../../utils/tags';
import { attendeeNamesOf, hasAnyAttendee } from '../../utils/attendees';
import { isUpcoming, localToday, sortUpcoming } from '../../utils/upcoming';
import ErrorScreen from '../../components/ErrorScreen';
import { cityName } from '../../utils/placeNames';

const SORTS = ['date_desc', 'date_asc', 'rating_desc', 'artist_asc'];
const VIEW_KEY = 'collection-view';

// Remembered per device; unavailable storage (private mode) just means
// the default view.
function readSavedView() {
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    return saved === 'list' || saved === 'photos' ? saved : null;
  } catch {
    return null;
  }
}

export default function Collection() {
  const { t, date, locale } = useI18n();
  const [view, setView] = useState('photos');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [entries, setEntries] = useState([]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('date_desc');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [festivalFilter, setFestivalFilter] = useState([]); // festival names; empty = no filter
  const [tagFilter, setTagFilter] = useState([]); // your tag names; empty = no filter
  const [friendFilter, setFriendFilter] = useState([]); // people's names; empty = no filter
  const [tab, setTab] = useState('past'); // 'past' or 'upcoming'

  // Each tab has its own festivals, tags and people to filter by.
  const chooseTab = (next) => {
    setTab(next);
    setFestivalFilter([]);
    setTagFilter([]);
    setFriendFilter([]);
    setFavoritesOnly(false);
  };

  useEffect(() => {
    const saved = readSavedView();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setView(saved);
  }, []);

  const chooseView = (next) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Not saved; the choice still applies for this visit.
    }
  };

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      // The session saved in the browser, not a round trip to the auth
      // server: only used to pick your shows, and the database checks the
      // token on every row anyway.
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) return;

      const { data, error } = await supabase
        .from('concert_entries')
        .select(
          `id, entry_type, event_date, rating, ticket_status, is_support, is_favorite, festival_id,
           artist_id, artists!concert_entries_artist_id_fkey(name, image_url), entry_co_artists(artist_id, position, artists(name)), venues(name, city, city_id, cities(name_en, name_pl)), festivals(name),
           entry_photos(url, is_cover), entry_tags(tags(name)), entry_attendees(guest_name, profiles(username))`
        )
        .eq('user_id', user.id);

      // A failed load must not look like an empty collection.
      if (error) {
        console.error('collection load failed:', error.message);
        setLoadError(error.message);
        setLoading(false);
        return;
      }

      // One batch request for every cover photo instead of one per entry.
      // Plans whose date has passed aren't upcoming; Home asks about those.
      const rows = (data ?? []).filter((e) => e.entry_type === 'attended' || isUpcoming(e, localToday()));
      const coverOf = (e) => (e.entry_photos ?? []).find((p) => p.is_cover)?.url;
      const coverPaths = rows.map(coverOf).filter(Boolean);
      const { data: signed } = coverPaths.length
        ? await supabase.storage.from('entry-photos').createSignedUrls(coverPaths, 3600)
        : { data: [] };
      const signedByPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

      const withCovers = rows.map((e) => {
        const cover = coverOf(e);
        return { ...e, coverUrl: (cover && signedByPath.get(cover)) || e.artists?.image_url || null };
      });
      setEntries(withCovers);
      setLoading(false);

      // Artists we have no photo for yet: look each up once, in the
      // background, and fill the covers in as they arrive.
      const missing = [...new Set(withCovers.filter((e) => !e.coverUrl && e.artist_id).map((e) => e.artist_id))];
      for (const artistId of missing) {
        try {
          const res = await fetch('/api/spotify/artist-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ artistId }),
          });
          const { imageUrl, deferred } = await res.json();
          // Spotify budget used up for now: the rest wait for the next visit.
          if (deferred) break;
          if (imageUrl) {
            setEntries((list) => list.map((e) => (e.artist_id === artistId && !e.coverUrl ? { ...e, coverUrl: imageUrl } : e)));
          }
        } catch {
          // No photo available; the placeholder stays.
        }
      }
    })();
  }, []);

  const pastEntries = useMemo(() => entries.filter((e) => e.entry_type === 'attended'), [entries]);
  const upcomingEntries = useMemo(() => entries.filter((e) => e.entry_type === 'planned'), [entries]);
  const tabEntries = tab === 'upcoming' ? upcomingEntries : pastEntries;

  const filtered = useMemo(() => {
    let list = tabEntries;
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (e) =>
          billedName(e)?.toLowerCase().includes(q) ||
          e.venues?.name?.toLowerCase().includes(q) ||
          cityName(e.venues, locale).toLowerCase().includes(q) ||
          (e.venues?.city ?? '').toLowerCase().includes(q)
      );
    }
    if (favoritesOnly) list = list.filter((e) => e.is_favorite);
    if (festivalFilter.length) list = list.filter((e) => festivalFilter.includes(e.festivals?.name));
    if (tagFilter.length) list = list.filter((e) => hasAnyTag(e, tagFilter));
    if (friendFilter.length) list = list.filter((e) => hasAnyAttendee(e, friendFilter));

    // Upcoming shows only make sense soonest first, with undated plans last.
    if (tab === 'upcoming') return sortUpcoming(list);

    return [...list].sort((a, b) => {
      if (sort === 'date_asc') return (a.event_date ?? '').localeCompare(b.event_date ?? '');
      if (sort === 'rating_desc') return (b.rating ?? 0) - (a.rating ?? 0);
      if (sort === 'artist_asc') return (billedName(a) ?? '').localeCompare(billedName(b) ?? '');
      return (b.event_date ?? '').localeCompare(a.event_date ?? '');
    });
  }, [tabEntries, tab, query, sort, favoritesOnly, festivalFilter, tagFilter, friendFilter, locale]);

  const festivalNames = useMemo(
    () => [...new Set(tabEntries.map((e) => e.festivals?.name).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [tabEntries]
  );
  const tagNames = useMemo(() => tagNamesOf(tabEntries), [tabEntries]);
  const friendNames = useMemo(() => attendeeNamesOf(tabEntries), [tabEntries]);

  if (loadError) {
    return (
      <ErrorScreen big=":(" title={t('errors.errorTitle')} body={t('errors.errorBody')}>
        <button
          onClick={() => window.location.reload()}
          className="flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-brand-foreground transition hover:brightness-105"
        >
          <RotateCw size={15} /> {t('errors.retry')}
        </button>
      </ErrorScreen>
    );
  }

  if (loading) {
    return (
      <main className="flex justify-center p-12">
        <Loader2 size={20} className="animate-spin text-muted" aria-label={t('common.loading')} />
      </main>
    );
  }

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6 md:py-10">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="marquee text-5xl">{t('collection.title')}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-sm text-muted">{t('collection.count', { count: tabEntries.length })}</p>
            {tab === 'past' && <FestivalsButton entries={pastEntries} />}
          </div>
        </div>
        <div role="tablist" aria-label={t('collection.view')} className="flex rounded-full border border-border p-1">
          {[
            { id: 'photos', icon: ImageIcon },
            { id: 'list', icon: List },
          ].map(({ id, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={view === id}
              onClick={() => chooseView(id)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition ${
                view === id ? 'bg-brand font-semibold text-brand-foreground' : 'text-muted hover:text-foreground'
              }`}
            >
              <Icon size={15} /> <span className="hidden sm:inline">{t(`collection.${id}`)}</span>
            </button>
          ))}
        </div>
      </div>

      <div role="tablist" aria-label={t('collection.when')} className="grid grid-cols-2 rounded-full border border-border p-1">
        {[
          { id: 'past', count: pastEntries.length },
          { id: 'upcoming', count: upcomingEntries.length },
        ].map(({ id, count }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => chooseTab(id)}
            className={`flex items-center justify-center gap-1.5 rounded-full py-1.5 text-sm font-medium transition ${
              tab === id ? 'bg-brand text-brand-foreground' : 'text-muted hover:text-foreground'
            }`}
          >
            {t(`collection.tabs.${id}`)}
            {count > 0 && <span className={`text-xs ${tab === id ? '' : 'text-brand'}`}>{count}</span>}
          </button>
        ))}
      </div>

      {tabEntries.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" size={17} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('collection.search')}
              aria-label={t('collection.search')}
              className="field rounded-full pl-10"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'past' && (
              <>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  aria-label={t('collection.sortBy')}
                  className="filter-select rounded-full px-3"
                >
                  {SORTS.map((id) => (
                    <option key={id} value={id}>
                      {t(`collection.sort.${id}`)}
                    </option>
                  ))}
                </select>
                <Chip active={favoritesOnly} onClick={() => setFavoritesOnly((v) => !v)}>
                  {t('collection.favorites')}
                </Chip>
              </>
            )}
            {friendNames.length > 0 && (
              <ChoiceFilter
                label={t('collection.friendFilter')}
                countLabel={(count) => t('collection.friendCount', { count })}
                names={friendNames}
                selected={friendFilter}
                onChange={setFriendFilter}
              />
            )}
            {festivalNames.length > 0 && (
              <ChoiceFilter
                label={t('collection.festivalFilter')}
                countLabel={(count) => t('collection.festivalCount', { count })}
                names={festivalNames}
                selected={festivalFilter}
                onChange={setFestivalFilter}
              />
            )}
            {tagNames.length > 0 && (
              <ChoiceFilter
                label={t('collection.tagFilter')}
                countLabel={(count) => t('collection.tagCount', { count })}
                names={tagNames}
                selected={tagFilter}
                onChange={setTagFilter}
                format={(name) => `#${name}`}
              />
            )}
          </div>
        </div>
      )}

      {tabEntries.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-border p-6">
          <p className="text-muted">{t(tab === 'upcoming' ? 'collection.emptyUpcoming' : 'collection.empty')}</p>
          <Link href="/log" className="rounded-full bg-brand px-4 py-2 text-sm font-bold text-brand-foreground">
            {t(tab === 'upcoming' ? 'collection.emptyUpcomingCta' : 'collection.emptyCta')}
          </Link>
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">{t('collection.noMatches')}</p>
      ) : view === 'list' ? (
        <div className="flex flex-col gap-3">
          {filtered.map((entry) => (
            <TicketStub key={entry.id} entry={entry} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {filtered.map((entry) => (
            <Link
              key={entry.id}
              href={`/entry/${entry.id}`}
              className="group relative aspect-[4/5] overflow-hidden rounded-xl bg-surface"
            >
              {entry.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={entry.coverUrl}
                  alt=""
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Music2 size={28} className="text-muted" />
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-background via-background/70 to-transparent p-3 pt-10">
                <p className="marquee truncate text-2xl">{billedName(entry) ?? t('common.unknownArtist')}</p>
                <p className="flex items-center justify-between text-xs text-muted">
                  <span>{date(entry.event_date)}</span>
                  {entry.rating != null && (
                    <span className="flex items-center gap-0.5 font-semibold text-brand">
                      <Star size={11} className="fill-brand" /> {formatRating(entry.rating, locale)}
                    </span>
                  )}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}

function Chip({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-3 py-1.5 text-sm transition ${
        active ? 'border-brand bg-brand font-semibold text-brand-foreground' : 'border-border text-muted hover:text-foreground'
      }`}
    >
      {children}
    </button>
  );
}

// "Festival: …" dropdown with a checkbox per festival the user has logged.
// Nothing ticked means no festival filter at all.
// Your festivals, one tap away: each with how many editions and sets, and
// a link to its page. Built from the shows already loaded.
function FestivalsButton({ entries }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const festivals = useMemo(() => summarizeFestivals(entries), [entries]);

  if (!festivals.length) return null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm transition ${
          open ? 'border-brand text-foreground' : 'border-border text-muted hover:border-brand hover:text-foreground'
        }`}
      >
        <Tent size={14} /> {t('collection.festivals')}
        <span className="text-xs text-brand">{festivals.length}</span>
      </button>
      {open && (
        <div className="absolute left-0 z-30 mt-2 w-72 rounded-xl border border-border bg-surface p-2 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.6)]">
          <ul className="max-h-72 overflow-y-auto">
            {festivals.map((f) => (
              <li key={f.id}>
                <Link
                  href={`/festival/${f.id}`}
                  className="flex items-baseline justify-between gap-3 rounded-lg px-2.5 py-2 text-sm hover:bg-surface-light"
                >
                  <span className="truncate font-medium">{f.name}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {f.editions > 1 && <>{t('festival.editions', { count: f.editions })}, </>}
                    {t('festival.sets', { count: f.sets })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// A dropdown of checkboxes (festivals, tags): "Label: All" until you pick.
function ChoiceFilter({ label, countLabel, names, selected, onChange, format = (name) => name }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (name) => onChange(selected.includes(name) ? selected.filter((n) => n !== name) : [...selected, name]);
  const summary =
    selected.length === 0
      ? t('collection.filterAll')
      : selected.length === 1
        ? format(selected[0])
        : countLabel(selected.length);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex max-w-56 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${
          selected.length ? 'border-brand bg-brand font-semibold text-brand-foreground' : 'border-border text-muted hover:text-foreground'
        }`}
      >
        <span className="truncate">
          {label}: {summary}
        </span>
        <ChevronDown size={14} className="shrink-0" />
      </button>
      {open && (
        <div className="absolute left-0 z-30 mt-2 w-64 rounded-xl border border-border bg-surface p-2 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.6)]">
          <div className="flex justify-between gap-2 border-b border-border px-1 pb-2">
            <button type="button" onClick={() => onChange(names)} className="text-sm font-medium text-brand">
              {t('collection.filterSelectAll')}
            </button>
            <button type="button" onClick={() => onChange([])} className="text-sm text-muted hover:text-foreground">
              {t('collection.filterClear')}
            </button>
          </div>
          <ul className="max-h-64 overflow-y-auto pt-1">
            {names.map((name) => {
              const checked = selected.includes(name);
              return (
                <li key={name}>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-surface-light">
                    <input type="checkbox" checked={checked} onChange={() => toggle(name)} className="sr-only" />
                    <span
                      aria-hidden="true"
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked ? 'border-brand bg-brand text-brand-foreground' : 'border-border'
                      }`}
                    >
                      {checked && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className="truncate">{format(name)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
