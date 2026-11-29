'use client';

import { useMemo, useState } from 'react';
import { Check, Sparkles, Users } from 'lucide-react';
import { useI18n } from '../../../../i18n/client';
import {
  artistCount,
  COMPLETED_SORTS,
  completedArtists,
  filterCompleted,
  sortCompleted,
} from '../../../../utils/completedSongs';

const STATUSES = ['complete', 'oneToGo', 'progress'];

// The song list with its controls: which songs (completed / one to go /
// everything in progress), sort order, one artist, same night only.
export default function CompletedView({ songs }) {
  const { t } = useI18n();
  const [status, setStatus] = useState('complete');
  const [sort, setSort] = useState('artists');
  const [artist, setArtist] = useState('');
  const [sameNight, setSameNight] = useState(false);

  const counts = useMemo(
    () => Object.fromEntries(STATUSES.map((s) => [s, filterCompleted(songs, { status: s }).length])),
    [songs]
  );
  const inStatus = useMemo(() => filterCompleted(songs, { status }), [songs, status]);
  const artists = useMemo(() => completedArtists(inStatus), [inStatus]);
  const shown = useMemo(
    () => sortCompleted(filterCompleted(songs, { status, artist: artist || null, sameNight: status === 'complete' && sameNight }), sort),
    [songs, status, artist, sameNight, sort]
  );

  // Each tab has its own artists; a choice that isn't there any more is dropped.
  const chooseStatus = (next) => {
    setStatus(next);
    if (artist && !completedArtists(filterCompleted(songs, { status: next })).includes(artist)) setArtist('');
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label={t('completed.status')} className="grid grid-cols-3 rounded-full border border-border p-1">
        {STATUSES.map((id) => (
          <button
            key={id}
            role="tab"
            aria-selected={status === id}
            onClick={() => chooseStatus(id)}
            className={`flex items-center justify-center gap-1.5 rounded-full px-2 py-1.5 text-sm font-medium transition ${
              status === id ? 'bg-brand text-brand-foreground' : 'text-muted hover:text-foreground'
            }`}
          >
            <span className="truncate">{t(`completed.tabs.${id}`)}</span>
            <span className={`text-xs ${status === id ? '' : 'text-brand'}`}>{counts[id]}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          aria-label={t('collection.sortBy')}
          className="filter-select rounded-full px-3"
        >
          {COMPLETED_SORTS.map((id) => (
            <option key={id} value={id}>
              {t(`completed.sort.${id}`)}
            </option>
          ))}
        </select>
        {artists.length > 1 && (
          <select
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            aria-label={t('completed.artist')}
            className={`filter-select max-w-56 rounded-full px-3 ${artist ? 'border-brand' : ''}`}
          >
            <option value="">{t('completed.allArtists')}</option>
            {artists.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
        {status === 'complete' && (
          <button
            type="button"
            onClick={() => setSameNight((v) => !v)}
            aria-pressed={sameNight}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${
              sameNight ? 'border-brand bg-brand font-semibold text-brand-foreground' : 'border-border text-muted hover:text-foreground'
            }`}
          >
            <Sparkles size={13} /> {t('completed.sameNight')}
          </button>
        )}
      </div>

      {status === 'oneToGo' && <p className="text-sm text-muted">{t('completed.oneToGoHint')}</p>}

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-5 py-6 text-center text-sm text-muted">
          {songs.length === 0 || counts[status] === 0 ? t(`completed.empty.${status}`) : t('completed.noMatches')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((song) => (
            <SongCard key={`${song.name}-${song.artists.map((a) => a.id).join()}`} song={song} />
          ))}
        </ul>
      )}
    </div>
  );
}

function SongCard({ song }) {
  const { t, date } = useI18n();
  const unseen = song.missing.filter((name) => !song.artists.some((a) => a.name === name));
  return (
    <li className={`flex flex-col gap-2.5 rounded-xl border p-4 ${song.complete ? 'border-brand/60 bg-surface' : 'border-border'}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">{song.name}</p>
        <div className="flex shrink-0 items-center gap-1.5">
          {song.sameNight && (
            <span className="flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-brand-foreground">
              <Sparkles size={11} /> {t('completed.sameNight')}
            </span>
          )}
          <span className="flex items-center gap-1 text-xs text-muted" title={t('completed.artistCount', { count: artistCount(song) })}>
            <Users size={12} /> {artistCount(song)}
          </span>
        </div>
      </div>
      <ul className="flex flex-wrap gap-2">
        {song.artists.map((artist) => (
          <li
            key={artist.id}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
              artist.heard ? 'border-brand/60 text-foreground' : 'border-dashed border-border text-muted'
            }`}
          >
            {artist.heard && <Check size={12} className="text-brand" />}
            <span className="font-medium">{artist.name}</span>
            {artist.firstHeard && <span className="text-muted">{date(artist.firstHeard)}</span>}
          </li>
        ))}
        {unseen.map((name) => (
          <li key={name} className="rounded-full border border-dashed border-border px-2.5 py-1 text-xs text-muted">
            {name}
          </li>
        ))}
      </ul>
    </li>
  );
}
