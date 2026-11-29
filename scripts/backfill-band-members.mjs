// One-time: fetches the whole lineup of every band already linked in
// artist_groups (Migos: Quavo, Offset, Takeoff), for Completed songs, which
// counts a band as its people. Bands linked from now on get their lineup
// when they're linked (ensureBandMembers in utils/catalogSync.js).
//
// MusicBrainz asks for at most one request per second; when it answers
// "busy" this waits and tries again, and after a few tries it stops (run it
// again later: finished bands are skipped).
//
// Run from the project folder: node scripts/backfill-band-members.mjs
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

for (const line of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i)] ??= line.slice(i + 1);
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const USER_AGENT = 'HeardItLive/0.1 (non-commercial concert diary)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { error: noColumn } = await db.from('artists').select('members_checked_at').limit(1);
if (noColumn) {
  console.log('artists.members_checked_at is missing: apply migration 0030 first (npx supabase db push).');
  process.exit(1);
}

class Busy extends Error {}
async function mb(path) {
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(1100);
    const res = await fetch(`https://musicbrainz.org/ws/2${path}`, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
    if (res.ok) return res.json();
    if (res.status !== 503) throw new Error(`MusicBrainz answered ${res.status}`);
    await sleep(5000 * (attempt + 1));
  }
  throw new Busy();
}

async function findOrCreateArtist({ mbid, name }) {
  const { data: byMbid } = await db.from('artists').select('id').eq('setlistfm_mbid', mbid).maybeSingle();
  if (byMbid) return byMbid;
  const { data: byName } = await db.from('artists').select('id').ilike('name', name.replace(/[\\%_]/g, (c) => `\\${c}`)).limit(1).maybeSingle();
  if (byName) return byName;
  const { data: created } = await db.from('artists').insert({ name, setlistfm_mbid: mbid }).select('id').single();
  return created;
}

const { data: links } = await db.from('artist_groups').select('group_id');
const groupIds = [...new Set(links.map((l) => l.group_id))];
const { data: bands } = await db
  .from('artists')
  .select('id, name, setlistfm_mbid, members_checked_at')
  .in('id', groupIds)
  .is('members_checked_at', null)
  .not('setlistfm_mbid', 'is', null);
console.log(`${bands.length} bands to look up, about ${Math.ceil((bands.length * 1.2) / 60)} min`);

let done = 0;
for (const band of bands) {
  let data;
  try {
    data = await mb(`/artist/${band.setlistfm_mbid}?inc=artist-rels&fmt=json`);
  } catch (err) {
    if (err instanceof Busy) {
      console.log(`MusicBrainz stayed busy. Stopped after ${done} of ${bands.length}; run again later to finish.`);
      break;
    }
    console.log(`  skipped ${band.name}: ${err.message}`);
    continue;
  }
  const members = [
    ...new Map(
      (data.relations ?? [])
        .filter((rel) => rel.type === 'member of band' && rel.direction === 'backward' && rel.artist?.id)
        .map((rel) => [rel.artist.id, { mbid: rel.artist.id, name: rel.artist.name }])
    ).values(),
  ];
  for (const member of members) {
    const row = await findOrCreateArtist(member);
    if (row && row.id !== band.id) await db.from('artist_groups').upsert({ artist_id: row.id, group_id: band.id });
  }
  await db.from('artists').update({ members_checked_at: new Date().toISOString() }).eq('id', band.id);
  done += 1;
  console.log(`  ${band.name}: ${members.map((m) => m.name).join(', ') || 'no members listed'}`);
}
console.log(`Done: ${done} bands.`);
