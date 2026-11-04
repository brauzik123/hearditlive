import { normalizeSongName } from './normalize';

// Most-heard songs for Stats. Setlists spell the same song differently
// ("Gemstone", "GEMSTONE", "Gemstone (feat. X)"), so plays are counted by
// the same matching the Songs page uses, under the spelling used most.
export function topSongs(rows, limit) {
  const songs = new Map();
  for (const row of rows) {
    const key = normalizeSongName(row.song_name);
    if (!key) continue;
    const song = songs.get(key) ?? { count: 0, spellings: new Map() };
    song.count += 1;
    song.spellings.set(row.song_name, (song.spellings.get(row.song_name) ?? 0) + 1);
    songs.set(key, song);
  }
  return [...songs.values()]
    .map(({ count, spellings }) => ({
      // Map order is first-seen, so a tie keeps the first spelling.
      name: [...spellings].reduce((best, next) => (next[1] > best[1] ? next : best))[0],
      count,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit);
}
