import Link from 'next/link';
import { ArrowLeft, Check, Sparkles } from 'lucide-react';
import { createClient } from '../../../utils/supabase/server';
import { getI18n } from '../../../i18n/server';
import { getCompletedSongs } from '../../../utils/completedData';

// Collaborations you've heard live from every artist on them, and the ones
// one artist away.
export default async function CompletedSongsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [{ t, date }, songs] = await Promise.all([getI18n(), getCompletedSongs(supabase, user.id)]);

  const completed = songs.filter((s) => s.complete);
  const oneToGo = songs.filter((s) => s.missing.length === 1);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-6 md:py-10">
      <Link href="/songs" className="flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft size={16} /> {t('nav.songs')}
      </Link>
      <div>
        <h1 className="marquee text-5xl">{t('completed.title')}</h1>
        <p className="mt-1 max-w-prose text-sm text-muted">{t('completed.subtitle')}</p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="marquee text-3xl">
          {t('completed.done')} <span className="text-brand">{completed.length}</span>
        </h2>
        {completed.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-5 py-6 text-center text-sm text-muted">{t('completed.none')}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {completed.map((song) => (
              <SongCard key={`${song.name}-${song.artists.map((a) => a.id).join()}`} song={song} t={t} date={date} />
            ))}
          </ul>
        )}
      </section>

      {oneToGo.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="marquee text-3xl">
            {t('completed.oneToGo')} <span className="text-muted">{oneToGo.length}</span>
          </h2>
          <p className="-mt-1 text-sm text-muted">{t('completed.oneToGoHint')}</p>
          <ul className="flex flex-col gap-3">
            {oneToGo.map((song) => (
              <SongCard key={`${song.name}-${song.artists.map((a) => a.id).join()}`} song={song} t={t} date={date} />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function SongCard({ song, t, date }) {
  return (
    <li className={`flex flex-col gap-2.5 rounded-xl border p-4 ${song.complete ? 'border-brand/60 bg-surface' : 'border-border'}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">{song.name}</p>
        {song.sameNight && (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-brand-foreground">
            <Sparkles size={11} /> {t('completed.sameNight')}
          </span>
        )}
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
        {song.missing
          .filter((name) => !song.artists.some((a) => a.name === name))
          .map((name) => (
            <li key={name} className="rounded-full border border-dashed border-border px-2.5 py-1 text-xs text-muted">
              {name}
            </li>
          ))}
      </ul>
    </li>
  );
}
