import { geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { mapBounds, placeLabels } from '../utils/mapLayout';

// Where your shows were, drawn on the server as plain SVG: country shapes
// (Natural Earth, via world-atlas), a dot per city sized by visits, and a
// line from home to each. No map tiles and no script in the browser.

const W = 800;
const H = 600;
const COUNTRIES = feature(world, world.objects.countries).features;

// points: from utils/travel.js cityPoints, each with a display `label`.
export default function ShowsMap({ points, home, label }) {
  const b = mapBounds(points);
  const frame = {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[b.west, b.south], [b.east, b.north]] },
  };
  const projection = geoMercator().fitSize([W, H], frame);
  const path = geoPath(projection).digits(1);

  // Only countries that reach into the frame.
  const shapes = COUNTRIES.map((country) => {
    const [[x0, y0], [x1, y1]] = path.bounds(country);
    if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) return null;
    return { id: country.id, d: path(country) };
  }).filter((shape) => shape?.d);

  const maxVisits = Math.max(...points.map((p) => p.visits));
  const dots = placeLabels(
    points.map((p) => {
      const [x, y] = projection([p.lng, p.lat]);
      return { ...p, x, y, r: 4 + 8 * Math.sqrt(p.visits / maxVisits) };
    }),
    { width: W }
  );
  const homeDot = home && dots.find((d) => d.geoname_id === home.geoname_id);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full rounded-2xl border border-border bg-background">
      <defs>
        <clipPath id="map-frame">
          <rect width={W} height={H} rx="16" />
        </clipPath>
      </defs>
      <g clipPath="url(#map-frame)">
        {shapes.map((shape) => (
          <path key={shape.id} d={shape.d} className="fill-surface stroke-border" strokeWidth="0.8" />
        ))}
        {homeDot &&
          dots
            .filter((d) => d !== homeDot)
            .map((d) => (
              <line
                key={`line-${d.geoname_id}`}
                x1={homeDot.x}
                y1={homeDot.y}
                x2={d.x}
                y2={d.y}
                className="stroke-brand"
                strokeWidth="1.2"
                strokeDasharray="4 5"
                opacity="0.45"
              />
            ))}
        {dots.map((d) => (
          <g key={d.geoname_id}>
            <title>{d.label}</title>
            {d === homeDot && <circle cx={d.x} cy={d.y} r={d.r + 5} className="fill-none stroke-brand" strokeWidth="1.5" />}
            <circle cx={d.x} cy={d.y} r={d.r} className="fill-brand stroke-background" strokeWidth="1.5" />
          </g>
        ))}
        {dots
          .filter((d) => d.anchor)
          .map((d) => (
            <text
              key={`label-${d.geoname_id}`}
              x={d.anchor === 'start' ? d.x + d.r + 6 : d.x - d.r - 6}
              y={d.y}
              textAnchor={d.anchor}
              dominantBaseline="central"
              className="fill-foreground stroke-background text-[13px] font-semibold"
              strokeWidth="3"
              paintOrder="stroke"
            >
              {d.label}
            </text>
          ))}
      </g>
    </svg>
  );
}
