import { describe, expect, it } from 'vitest';
import { topSongs } from './topSongs';

const rows = (...names) => names.map((song_name) => ({ song_name }));

describe('topSongs', () => {
  it('counts different spellings of a song together', () => {
    const top = topSongs(rows('Gemstone', 'GEMSTONE', 'Gemstone', 'E85'), 10);
    expect(top).toEqual([
      { name: 'Gemstone', count: 3 },
      { name: 'E85', count: 1 },
    ]);
  });

  it('merges guest tags the way the Songs page does', () => {
    expect(topSongs(rows('Rosary (feat. Travis Scott)', 'Rosary', 'Rosary'), 10)).toEqual([{ name: 'Rosary', count: 3 }]);
  });

  it('shows the most used spelling, the first one on a tie', () => {
    expect(topSongs(rows('GEMSTONE', 'Gemstone'), 10)[0].name).toBe('GEMSTONE');
  });

  it('keeps the top ones only and skips blank names', () => {
    expect(topSongs(rows('A', 'A', 'B', '  '), 1)).toEqual([{ name: 'A', count: 2 }]);
  });
});
