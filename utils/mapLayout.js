// Framing the shows map and placing its labels. Pure: no map data here.

// The area to show around the cities: their bounding box, opened up to at
// least a region's size (one city alone would otherwise be zoomed in on a
// single point) and padded so edge dots aren't cut off.
export function mapBounds(points, { minLat = 5, minLng = 8, pad = 0.18 } = {}) {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  let [south, north] = [Math.min(...lats), Math.max(...lats)];
  let [west, east] = [Math.min(...lngs), Math.max(...lngs)];
  const grow = (lo, hi, min) => {
    const span = Math.max(hi - lo, min) * (1 + 2 * pad);
    const mid = (lo + hi) / 2;
    return [mid - span / 2, mid + span / 2];
  };
  [south, north] = grow(south, north, minLat);
  [west, east] = grow(west, east, minLng);
  return {
    south: Math.max(south, -80),
    north: Math.min(north, 80),
    west: Math.max(west, -180),
    east: Math.min(east, 180),
  };
}

// City labels, biggest cities first: to the right of the dot, or the left
// if that's taken, or none (the dot still has its name on hover). Points
// need x, y, r and label; returns them with { anchor: 'start'|'end'|null }.
export function placeLabels(points, { charWidth = 7.2, height = 15, gap = 6, width = Infinity } = {}) {
  const taken = [];
  const overlaps = (box) =>
    box.x0 < 0 ||
    box.x1 > width ||
    taken.some((t) => box.x0 < t.x1 && box.x1 > t.x0 && box.y0 < t.y1 && box.y1 > t.y0);
  // Every dot is in the way too.
  for (const p of points) taken.push({ x0: p.x - p.r, x1: p.x + p.r, y0: p.y - p.r, y1: p.y + p.r });

  return points.map((p) => {
    const w = p.label.length * charWidth;
    const y0 = p.y - height / 2;
    const right = { x0: p.x + p.r + gap, x1: p.x + p.r + gap + w, y0, y1: y0 + height };
    const left = { x0: p.x - p.r - gap - w, x1: p.x - p.r - gap, y0, y1: y0 + height };
    for (const [box, anchor] of [
      [right, 'start'],
      [left, 'end'],
    ]) {
      if (!overlaps(box)) {
        taken.push(box);
        return { ...p, anchor };
      }
    }
    return { ...p, anchor: null };
  });
}
