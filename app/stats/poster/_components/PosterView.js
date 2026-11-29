'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Download, Loader2, Share2 } from 'lucide-react';
import { useI18n } from '../../../../i18n/client';

export default function PosterView({ years }) {
  const { t } = useI18n();
  const [year, setYear] = useState(years[0] ?? 'all');
  const [loaded, setLoaded] = useState(null); // the src that finished loading
  const [sharing, setSharing] = useState(false);
  const src = `/api/poster?year=${year}`;
  const fileName = `heard-it-live-${year === 'all' ? 'all-time' : year}.png`;

  // On phones, the share sheet (Instagram story, Messages, Photos); on
  // computers, a plain download.
  const share = async () => {
    setSharing(true);
    try {
      const blob = await (await fetch(src)).blob();
      const file = new File([blob], fileName, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        const url = URL.createObjectURL(blob);
        const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      // Closing the share sheet lands here too; nothing to report.
    }
    setSharing(false);
  };

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-5 px-4 py-6 md:py-10">
      <Link href="/stats" className="flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft size={16} /> {t('nav.stats')}
      </Link>
      <div>
        <h1 className="marquee text-5xl">{t('poster.title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('poster.subtitle')}</p>
      </div>

      <div role="tablist" aria-label={t('poster.yearLabel')} className="flex flex-wrap gap-2">
        {[...years, 'all'].map((option) => (
          <button
            key={option}
            role="tab"
            aria-selected={year === option}
            onClick={() => setYear(option)}
            className={`rounded-full border px-3.5 py-1.5 text-sm transition ${
              year === option ? 'border-brand bg-brand font-semibold text-brand-foreground' : 'border-border text-muted hover:text-foreground'
            }`}
          >
            {option === 'all' ? t('poster.allTime') : option}
          </button>
        ))}
      </div>

      <div className="relative mx-auto aspect-[9/16] w-full max-w-sm overflow-hidden rounded-2xl bg-surface">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={src}
          src={src}
          alt={t('poster.alt', { year: year === 'all' ? t('poster.allTime') : year })}
          onLoad={() => setLoaded(src)}
          className={`h-full w-full object-cover transition-opacity ${loaded === src ? 'opacity-100' : 'opacity-0'}`}
        />
        {loaded !== src && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-muted">
            <Loader2 size={20} className="animate-spin" /> {t('poster.making')}
          </div>
        )}
      </div>

      <div className="mx-auto flex w-full max-w-sm gap-2">
        <button
          onClick={share}
          disabled={sharing || loaded !== src}
          className="flex flex-1 items-center justify-center gap-2 rounded-full bg-brand py-3 font-bold text-brand-foreground transition hover:brightness-105 disabled:opacity-60"
        >
          {sharing ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />} {t('poster.share')}
        </button>
        <a
          href={src}
          download={fileName}
          aria-label={t('poster.download')}
          className="flex items-center justify-center rounded-full border border-border px-4 transition hover:border-brand"
        >
          <Download size={18} />
        </a>
      </div>
    </main>
  );
}
