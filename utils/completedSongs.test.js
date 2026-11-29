import { describe, expect, it } from 'vitest';
import { artistCount, completedArtists, completedSongs, creditedArtists, creditText, filterCompleted, sortCompleted, umbrellaCredits } from './completedSongs';

describe('creditText', () => {
  it('finds the guests in a title', () => {
    expect(creditText('Rosary (feat. Travis Scott)')).toBe('Travis Scott');
    expect(creditText('Trance (with Travis Scott & Young Thug)')).toBe('Travis Scott & Young Thug');
    expect(creditText('I Can’t Save You (Interlude) [with Future & feat. Don Toliver]')).toBe('Future & feat. Don Toliver');
    expect(creditText('WISH FEAT. KIDDO MARV')).toBe('KIDDO MARV');
    expect(creditText('Gemstone')).toBe('');
    expect(creditText('Song (Remastered 2011)')).toBe('');
  });
});

describe('creditedArtists', () => {
  const known = [
    { id: 'q', name: 'Quavo' },
    { id: 'o', name: 'Offset' },
    { id: 't', name: 'Tyler, The Creator' },
    { id: 'l', name: 'Lil Uzi Vert' },
  ];

  it('picks out artists you know, even with commas in their name', () => {
    expect(creditedArtists('Quavo & Offset', known).found.map((a) => a.id)).toEqual(['o', 'q']);
    expect(creditedArtists('Tyler, The Creator', known)).toEqual({ found: [known[2]], unknown: [] });
  });

  it('keeps the names you have never seen', () => {
    const { found, unknown } = creditedArtists('Lil Uzi Vert & Skepta', known);
    expect(found.map((a) => a.id)).toEqual(['l']);
    expect(unknown).toEqual(['Skepta']);
  });
});

describe('completedSongs', () => {
  const names = new Map([
    ['don', 'Don Toliver'],
    ['travis', 'Travis Scott'],
    ['quavo', 'Quavo'],
    ['offset', 'Offset'],
    ['kendrick', 'Kendrick Lamar'],
  ]);
  const show = (id, date, ...billed) => ({ id, event_date: date, billed: billed.map((b) => ({ id: b, name: names.get(b) })) });
  const shows = [
    show('s1', '2024-07-01', 'don'),
    show('s2', '2025-03-01', 'travis'),
    show('s3', '2025-05-01', 'quavo'),
    show('s4', '2026-01-01', 'kendrick'),
  ];
  const catalog = [
    { artist_id: 'don', name: 'Rosary (feat. Travis Scott)' },
    { artist_id: 'don', name: 'Had Enough (feat. Quavo & Offset)' },
    { artist_id: 'don', name: 'Never Heard (feat. Travis Scott)' },
    { artist_id: 'kendrick', name: 'All The Stars (with SZA)' },
    { artist_id: 'kendrick', name: 'Alright' },
  ];

  it('completes a song heard from every artist on it, at their own shows', () => {
    const rows = [
      { entry_id: 's1', song_name: 'Rosary' },
      { entry_id: 's2', song_name: 'ROSARY' },
    ];
    const [rosary] = completedSongs({ shows, rows, catalog, names });
    expect(rosary).toMatchObject({ name: 'Rosary (feat. Travis Scott)', complete: true, sameNight: false, missing: [] });
    expect(rosary.artists.map((a) => [a.name, a.firstHeard])).toEqual([
      ['Don Toliver', '2024-07-01'],
      ['Travis Scott', '2025-03-01'],
    ]);
  });

  it('completes it in one night when the featured artist came on stage', () => {
    const rows = [{ entry_id: 's1', song_name: 'Rosary', guest_artist_id: 'travis' }];
    const [rosary] = completedSongs({ shows, rows, catalog, names });
    expect(rosary).toMatchObject({ complete: true, sameNight: true });
  });

  it('lists who is still missing', () => {
    const rows = [
      { entry_id: 's1', song_name: 'Had Enough' },
      { entry_id: 's3', song_name: 'Had Enough' },
      { entry_id: 's4', song_name: 'All the Stars' },
    ];
    const results = completedSongs({ shows, rows, catalog, names });
    expect(results.map((r) => [r.name, r.complete, r.missing])).toEqual([
      ['All The Stars (with SZA)', false, ['SZA']],
      ['Had Enough (feat. Quavo & Offset)', false, ['Offset']],
    ]);
    // Never "same night" while someone on it is missing.
    expect(results.every((r) => !r.sameNight)).toBe(true);
  });

  it('skips the guest’s copy of a song, whose title names the guest', () => {
    // Moth To A Flame is Swedish House Mafia's; The Weeknd's catalog has it
    // as "(with The Weeknd)", which doesn't say whose song it is.
    const weeknd = new Map([...names, ['weeknd', 'The Weeknd']]);
    const shows2 = [...shows, show('s5', '2026-08-05', 'weeknd')];
    const rows = [{ entry_id: 's5', song_name: 'Moth To A Flame' }];
    const moth = { artist_id: 'weeknd', name: 'Moth To A Flame (with The Weeknd)' };
    expect(completedSongs({ shows: shows2, rows, catalog: [moth], names: weeknd })).toEqual([]);
  });

  describe('with Spotify credits stored', () => {
    const weeknd = new Map([...names, ['weeknd', 'The Weeknd'], ['carti', 'Playboi Carti']]);
    const shows2 = [...shows, show('s5', '2026-08-05', 'weeknd'), show('s8', '2024-07-14', 'carti')];

    it('knows the guest’s copy is someone else’s song, and who is missing', () => {
      const rows = [{ entry_id: 's5', song_name: 'Moth To A Flame' }];
      const moth = { artist_id: 'weeknd', name: 'Moth To A Flame (with The Weeknd)', credits: ['Swedish House Mafia', 'The Weeknd'] };
      const [result] = completedSongs({ shows: shows2, rows, catalog: [moth], names: weeknd });
      expect(result).toMatchObject({ complete: false, missing: ['Swedish House Mafia'] });
      expect(result.artists.map((a) => [a.name, a.heard])).toEqual([['The Weeknd', true]]);
    });

    it('counts a feature, whose title doesn’t name the main artist', () => {
      // "GOOD CREDIT" is Playboi Carti's, with Kendrick Lamar on it.
      const rows = [
        { entry_id: 's8', song_name: 'GOOD CREDIT' },
        { entry_id: 's4', song_name: 'Good Credit' },
      ];
      const good = { artist_id: 'kendrick', name: 'GOOD CREDIT', is_feature: true, credits: ['Playboi Carti', 'Kendrick Lamar'] };
      const [result] = completedSongs({ shows: shows2, rows, catalog: [good], names: weeknd });
      expect(result).toMatchObject({ complete: true, sameNight: false });
      expect(result.artists.map((a) => a.name)).toEqual(['Playboi Carti', 'Kendrick Lamar']);
    });

    it('shows a song once when both artists’ catalogs have it, under its fullest title', () => {
      const rows = [{ entry_id: 's5', song_name: 'Timeless', guest_artist_id: 'carti' }];
      const catalog2 = [
        { artist_id: 'carti', name: 'Timeless', is_feature: true, credits: ['The Weeknd', 'Playboi Carti'] },
        { artist_id: 'weeknd', name: 'Timeless (feat Playboi Carti)' },
      ];
      const results = completedSongs({ shows: shows2, rows, catalog: catalog2, names: weeknd });
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({ name: 'Timeless (feat Playboi Carti)', complete: true, sameNight: true });
    });

    it('still skips a feature with no credits stored yet', () => {
      const rows = [{ entry_id: 's4', song_name: 'GOOD CREDIT' }];
      const good = { artist_id: 'kendrick', name: 'GOOD CREDIT', is_feature: true };
      expect(completedSongs({ shows: shows2, rows, catalog: [good], names: weeknd })).toEqual([]);
    });
  });

  it('keeps the main artist’s copy of the same collaboration', () => {
    // Ric Flair Drip is in Offset's catalog and Metro Boomin's.
    const withOffset = new Map([...names, ['offset2', 'Offset'], ['metro', 'Metro Boomin']]);
    const shows2 = [...shows, show('s6', '2023-06-30', 'metro'), show('s7', '2024-07-14', 'offset2')];
    const rows = [
      { entry_id: 's6', song_name: 'Ric Flair Drip' },
      { entry_id: 's7', song_name: 'Ric Flair Drip' },
    ];
    const catalog2 = [
      { artist_id: 'offset2', name: 'Ric Flair Drip (with Metro Boomin)' },
      { artist_id: 'metro', name: 'Ric Flair Drip (with Metro Boomin)' },
    ];
    const results = completedSongs({ shows: shows2, rows, catalog: catalog2, names: withOffset });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ complete: true, sameNight: false });
    expect(results[0].artists.map((a) => a.name)).toEqual(['Offset', 'Metro Boomin']);
  });

  it('ignores songs nobody on them was heard playing, and songs without guests', () => {
    const rows = [
      { entry_id: 's4', song_name: 'Rosary' }, // Kendrick's show, not Rosary's artists
      { entry_id: 's4', song_name: 'Alright' },
    ];
    expect(completedSongs({ shows, rows, catalog, names })).toEqual([]);
  });

  it('puts completed songs first, most recently completed first', () => {
    const rows = [
      { entry_id: 's1', song_name: 'Rosary' },
      { entry_id: 's2', song_name: 'Rosary' },
      { entry_id: 's1', song_name: 'Had Enough', guest_artist_id: 'quavo' },
      { entry_id: 's1', song_name: 'Never Heard' },
    ];
    const results = completedSongs({ shows, rows, catalog, names });
    expect(results.map((r) => [r.name, r.complete])).toEqual([
      ['Rosary (feat. Travis Scott)', true],
      ['Had Enough (feat. Quavo & Offset)', false],
      ['Never Heard (feat. Travis Scott)', false],
    ]);
  });
});

describe('sorting and filtering', () => {
  const song = (name, artists, { missing = [], sameNight = false } = {}) => ({
    name,
    artists: artists.map(([artistName, firstHeard]) => ({ id: artistName, name: artistName, heard: !!firstHeard, firstHeard })),
    missing,
    complete: missing.length === 0,
    sameNight,
  });
  const songs = [
    song('Rosary', [['Don', '2024-01-01'], ['Travis', '2025-01-01']]),
    song('Trance', [['Metro', '2023-01-01'], ['Travis', '2023-02-01'], ['Thug', '2023-03-01']], { sameNight: true }),
    song('Had Enough', [['Don', '2024-01-01'], ['Quavo', '2024-05-01'], ['Offset', null]], { missing: ['Offset'] }),
    song('K9', [['Don', '2026-01-01']], { missing: ['SahBabii', 'Someone'] }),
  ];
  const names = (list) => list.map((s) => s.name);

  it('counts everyone on a song, seen or not', () => {
    expect(songs.map(artistCount)).toEqual([2, 3, 3, 3]);
  });

  it('sorts by most artists, then most recent', () => {
    expect(names(sortCompleted(songs, 'artists'))).toEqual(['K9', 'Had Enough', 'Trance', 'Rosary']);
    expect(names(sortCompleted(songs, 'recent'))).toEqual(['K9', 'Rosary', 'Had Enough', 'Trance']);
    expect(names(sortCompleted(songs, 'name'))).toEqual(['Had Enough', 'K9', 'Rosary', 'Trance']);
  });

  it('filters by status, artist and same night', () => {
    expect(names(filterCompleted(songs))).toEqual(['Rosary', 'Trance']);
    expect(names(filterCompleted(songs, { status: 'oneToGo' }))).toEqual(['Had Enough']);
    expect(names(filterCompleted(songs, { status: 'progress' }))).toEqual(['Had Enough', 'K9']);
    expect(names(filterCompleted(songs, { artist: 'Travis' }))).toEqual(['Rosary', 'Trance']);
    expect(names(filterCompleted(songs, { status: 'progress', artist: 'SahBabii' }))).toEqual(['K9']);
    expect(names(filterCompleted(songs, { sameNight: true }))).toEqual(['Trance']);
  });

  it('lists the artists, most songs first', () => {
    expect(completedArtists(songs).slice(0, 2)).toEqual(['Don', 'Travis']);
  });
});

describe('bands and umbrella credits', () => {
  const names = new Map([
    ['quavo', 'Quavo'],
    ['offset', 'Offset'],
    ['gucci', 'Gucci Mane'],
    ['migos', 'Migos'],
    ['jid', 'JID'],
    ['cole', 'J. Cole'],
    ['kenny', 'Kenny Mason'],
  ]);
  const show = (id, date, ...billed) => ({ id, event_date: date, billed: billed.map((b) => ({ id: b, name: names.get(b) })) });
  const migos = { id: 'migos', name: 'Migos', members: [{ id: 'quavo', name: 'Quavo' }, { id: 'offset', name: 'Offset' }, { id: 'takeoff', name: 'Takeoff' }] };
  const slippery = { artist_id: 'gucci', name: 'Slippery', is_feature: true, credits: ['Migos', 'Gucci Mane'] };

  it('needs every member of a band, not just the band name', () => {
    const shows = [show('s1', '2024-01-01', 'gucci'), show('s2', '2024-08-09', 'quavo'), show('s3', '2024-07-14', 'offset')];
    const rows = ['s1', 's2', 's3'].map((entry_id) => ({ entry_id, song_name: 'Slippery' }));
    const [song] = completedSongs({ shows, rows, catalog: [slippery], names, groups: [migos] });
    expect(song.artists.map((a) => [a.name, a.group, a.heard])).toEqual([
      ['Quavo', 'Migos', true],
      ['Offset', 'Migos', true],
      ['Takeoff', 'Migos', false],
      ['Gucci Mane', null, true],
    ]);
    expect(song).toMatchObject({ complete: false, missing: ['Takeoff'] });
    expect(artistCount(song)).toBe(4);
  });

  it('counts a show billed as the band for every member', () => {
    const shows = [show('s1', '2018-05-01', 'migos', 'gucci')];
    const rows = [{ entry_id: 's1', song_name: 'Slippery' }];
    const [song] = completedSongs({ shows, rows, catalog: [slippery], names, groups: [migos] });
    expect(song).toMatchObject({ complete: true, sameNight: true });
  });

  it('keeps a band as one artist while its members are unknown', () => {
    const shows = [show('s1', '2024-01-01', 'gucci')];
    const rows = [{ entry_id: 's1', song_name: 'Slippery' }];
    const [song] = completedSongs({ shows, rows, catalog: [slippery], names });
    expect(song.missing).toEqual(['Migos']);
  });

  it('leaves ignored names out, and says which', () => {
    const shows = [show('s1', '2026-01-01', 'jid'), show('s2', '2026-02-01', 'cole'), show('s3', '2026-03-01', 'kenny')];
    const rows = ['s1', 's2', 's3'].map((entry_id) => ({ entry_id, song_name: 'Stick' }));
    const stick = { artist_id: 'jid', name: 'Stick', credits: ['Dreamville', 'JID', 'J. Cole', 'Kenny Mason', 'Sheck Wes'] };
    const [song] = completedSongs({ shows, rows, catalog: [stick], names, ignored: new Set(['dreamville']) });
    expect(artistCount(song)).toBe(4);
    expect(song.missing).toEqual(['Sheck Wes']);
    expect(song.ignored).toEqual(['Dreamville']);
  });
});

describe('a song read from its title and from Spotify’s credits', () => {
  it('trusts the credits, so a joint album doesn’t add its catalog’s artist', () => {
    const names = new Map([
      ['jid', 'JID'],
      ['cole', 'J. Cole'],
      ['bas', 'Bas'],
    ]);
    const shows = [{ id: 's1', event_date: '2026-01-01', billed: [{ id: 'jid', name: 'JID' }] }];
    const rows = [{ entry_id: 's1', song_name: 'Costa Rica' }];
    const catalog = [
      { artist_id: 'cole', name: 'Costa Rica (with Bas & JID feat. Smokepurpp)' },
      { artist_id: 'jid', name: 'Costa Rica', is_feature: true, credits: ['Dreamville', 'Bas', 'JID', 'Smokepurpp'] },
    ];
    const results = completedSongs({ shows, rows, catalog, names, ignored: new Set(['dreamville']) });
    expect(results).toHaveLength(1);
    expect(results[0].artists.map((a) => a.name)).toEqual(['Bas', 'JID']);
    expect(results[0].missing).toEqual(['Bas', 'Smokepurpp']);
  });
});

describe('umbrellaCredits', () => {
  it('spots a label listed first over a crowd, never a real group', () => {
    const catalog = [
      { credits: ['Dreamville', 'JID', 'J. Cole', 'Kenny Mason', 'Sheck Wes'] },
      { credits: ['Dreamville', 'EARTHGANG', 'J. Cole', 'Smino', 'Saba'] },
      { credits: ['SB Maffija', 'Białas', 'Kinny Zimmer', 'Pedro', 'francis'] },
      { credits: ['Migos', 'Gucci Mane'] },
      { credits: ['Gucci Mane', 'Migos', 'Lil Yachty'] },
      { credits: ['Metro Boomin', 'Travis Scott', 'Young Thug'] },
    ];
    expect([...umbrellaCredits(catalog)].sort()).toEqual(['dreamville', 'sb maffija']);
  });

  it('drops a name as soon as one song credits it like a performer', () => {
    const catalog = [
      { credits: ['Big Crew', 'A', 'B', 'C'] },
      { credits: ['Big Crew', 'A'] },
    ];
    expect(umbrellaCredits(catalog).size).toBe(0);
  });
});
