import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { fitFontSize, layoutLineup } from '../../../utils/poster';

// Draws the poster (see route.js): a 1080×1920 PNG, the size of a phone
// story. Separate from the route so it can be rendered without a request.

const W = 1080;
const H = 1920;
const INK = '#1b1838';
const PAPER = '#f2edf9';
const AMBER = '#ffc23d';
const MUTED = '#a59ec4';

// The app's own typefaces, in a format the image renderer reads (woff).
// Latin plus latin-ext, for Polish letters.
const font = (file) => readFile(join(process.cwd(), 'assets/fonts', file));
const fontsPromise = Promise.all([
  font('big-shoulders-latin-800-normal.woff'),
  font('big-shoulders-latin-ext-800-normal.woff'),
  font('instrument-sans-latin-500-normal.woff'),
  font('instrument-sans-latin-ext-500-normal.woff'),
]).then(([display, displayExt, sans, sansExt]) => [
  { name: 'Display', data: display, weight: 800, style: 'normal' },
  { name: 'Display', data: displayExt, weight: 800, style: 'normal' },
  { name: 'Sans', data: sans, weight: 500, style: 'normal' },
  { name: 'Sans', data: sansExt, weight: 500, style: 'normal' },
]);

// Type per row: headliner, then each row further down the bill.
const TIERS = [
  { max: 190, color: AMBER, rowGap: 12 },
  { max: 104, color: PAPER, rowGap: 10 },
  { max: 72, color: PAPER, rowGap: 8 },
  { max: 52, color: MUTED, rowGap: 6 },
];
// Space between tiers, and the room the lineup has between the dashed rules.
const SECTION_GAP = 34;
const LINEUP_WIDTH = 820; // the frame leaves 852px inside
const LINEUP_HEIGHT = 860;

function dateRange(poster, locale) {
  if (!poster.firstDate) return '';
  if (poster.year === 'all') return `${poster.firstDate.slice(0, 4)} – ${poster.lastDate.slice(0, 4)}`;
  const fmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const day = (iso) => fmt.format(new Date(`${iso}T00:00:00Z`));
  return poster.firstDate === poster.lastDate ? day(poster.firstDate) : `${day(poster.firstDate)} – ${day(poster.lastDate)}`;
}

// poster: from utils/poster.js posterData; name: the username on top.
export async function renderPoster({ poster, name, t, locale }) {
  const { year } = poster;
  const lines = layoutLineup(poster.rows, { width: LINEUP_WIDTH, height: LINEUP_HEIGHT, tiers: TIERS, sectionGap: SECTION_GAP });
  const yearLabel = year === 'all' ? t('poster.allTime').toUpperCase() : year;
  const smallPrint = [
    t('stats.eventsLabel', { count: poster.outings }),
    t('stats.showsLabel', { count: poster.sets }),
    t('stats.citiesLabel', { count: poster.cities }),
    t('poster.countries', { count: poster.countries }),
  ].map((label, i) => `${[poster.outings, poster.sets, poster.cities, poster.countries][i]} ${label}`);

  return new ImageResponse(
    (
      <div
        style={{
          width: W,
          height: H,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          background: INK,
          color: PAPER,
          fontFamily: 'Sans',
          padding: 60,
        }}
      >
        <div
          style={{
            flex: 1,
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            border: `4px solid ${AMBER}`,
            borderRadius: 28,
            padding: '70px 50px 56px',
          }}
        >
          <div style={{ display: 'flex', fontSize: 30, letterSpacing: 8, color: MUTED, textTransform: 'uppercase' }}>
            {t('poster.presents')}
          </div>
          <div
            style={{
              display: 'flex',
              marginTop: 24,
              fontFamily: 'Display',
              fontSize: fitFontSize(t('poster.fest', { name }), { max: 150, min: 80, width: 900 }),
              lineHeight: 0.95,
              textTransform: 'uppercase',
              textAlign: 'center',
            }}
          >
            {t('poster.fest', { name })}
          </div>
          <div style={{ display: 'flex', fontFamily: 'Display', fontSize: fitFontSize(yearLabel, { max: 120, min: 64, width: 900 }), lineHeight: 1, color: AMBER, marginTop: 8 }}>
            {yearLabel}
          </div>
          <div style={{ display: 'flex', width: '100%', borderTop: `3px dashed ${MUTED}`, margin: '48px 0 40px', opacity: 0.6 }} />

          <div style={{ flex: 1, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            {lines.length === 0 ? (
              <div style={{ display: 'flex', fontSize: 40, color: MUTED }}>{t('poster.empty')}</div>
            ) : (
              lines.map((line, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: line.size * 0.3,
                    marginTop: i === 0 ? 0 : line.tier === lines[i - 1].tier ? TIERS[line.tier].rowGap : SECTION_GAP,
                    fontFamily: 'Display',
                    fontSize: line.size,
                    lineHeight: 1,
                    color: TIERS[line.tier].color,
                    textTransform: 'uppercase',
                  }}
                >
                  {line.names.map((name, j) => (
                    <div key={name} style={{ display: 'flex', alignItems: 'center', gap: line.size * 0.3 }}>
                      {j > 0 && <div style={{ display: 'flex', width: line.size * 0.13, height: line.size * 0.13, borderRadius: 999, background: AMBER }} />}
                      <div style={{ display: 'flex' }}>{name}</div>
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>

          <div style={{ display: 'flex', width: '100%', borderTop: `3px dashed ${MUTED}`, margin: '40px 0 32px', opacity: 0.6 }} />
          <div style={{ display: 'flex', fontSize: 34, color: PAPER, textAlign: 'center' }}>{smallPrint.join('  ·  ')}</div>
          {poster.venues.length > 0 && (
            <div style={{ display: 'flex', marginTop: 16, fontSize: 26, color: MUTED, textAlign: 'center', maxWidth: 900, justifyContent: 'center' }}>
              {poster.venues.slice(0, 5).join('  ·  ')}
            </div>
          )}
          <div style={{ display: 'flex', marginTop: 28, fontFamily: 'Display', fontSize: 40, letterSpacing: 4, color: AMBER, textTransform: 'uppercase' }}>
            {dateRange(poster, locale)}
          </div>
        </div>
        <div style={{ display: 'flex', marginTop: 26, fontFamily: 'Display', fontSize: 34, letterSpacing: 6, color: MUTED, textTransform: 'uppercase' }}>
          Heard It Live
        </div>
      </div>
    ),
    { width: W, height: H, fonts: await fontsPromise }
  );
}
