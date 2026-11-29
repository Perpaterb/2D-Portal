// Re-checks live leaderboard runs against the current physics (US-056).
//
// Every run on a global level with blue or orange in it was recorded with older physics. Each one is
// replayed as if it were made with today's physics; a run that still finishes in exactly the time on the
// leaderboard is kept, anything else is dropped. Reads only the public tables, with the same public key
// the game uses.
//
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... npx vite-node scripts/recheck-runs.ts [--sql <file>]
//
// With --sql it writes the migration that applies the result: the kept runs move to today's version,
// and every other older run on those levels is removed (so a run sent in after this check, which was
// never checked, does not linger as one the game can no longer play).
import { writeFileSync } from 'node:fs';
import { parseLevel, levelUsesColour, type LevelData } from '../src/sim/level';
import { runReplay, type Replay } from '../src/sim/replay';
import { SIM_VERSION } from '../src/sim/sim';

const base = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '');
const key = process.env.SUPABASE_ANON_KEY ?? '';
if (!base || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_ANON_KEY');
  process.exit(2);
}

async function rest<T>(path: string): Promise<T> {
  const r = await fetch(`${base}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return (await r.json()) as T;
}

interface RunRow { id: string; level_id: string; name: string; ticks: number; replay: Replay }

const levels = await rest<{ id: string; name: string; data: unknown }[]>('global_levels?select=id,name,data');
const runs = await rest<RunRow[]>('runs?select=id,level_id,name,ticks,replay&order=level_id,ticks');

const keep: string[] = [];
const drop: string[] = [];
let untouched = 0;
for (const lv of levels) {
  const level: LevelData = parseLevel(lv.data);
  const mine = runs.filter((r) => r.level_id === lv.id);
  if (!levelUsesColour(level)) {
    untouched += mine.length;
    continue;
  }
  for (const run of mine) {
    if (run.replay.sim === SIM_VERSION) {
      keep.push(run.id);
      console.log(`  already current  ${lv.name} / ${run.name}`);
      continue;
    }
    let result = 'error';
    try {
      const r = runReplay(level, { ...run.replay, sim: SIM_VERSION });
      result = r.finished ? `finishes in ${r.ticks} ticks` : 'does not finish';
      if (r.finished && r.ticks === run.ticks) keep.push(run.id);
      else drop.push(run.id);
    } catch (e) {
      result = `error: ${(e as Error).message}`;
      drop.push(run.id);
    }
    console.log(`${drop.includes(run.id) ? 'DROP' : 'keep'}  ${lv.name} / ${run.name}: ${run.ticks} ticks on the board, now ${result}`);
  }
}
console.log(`\n${keep.length} kept, ${drop.length} dropped, ${untouched} on levels with no blue or orange (untouched)`);

const sqlAt = process.argv.indexOf('--sql');
if (sqlAt > 0) {
  const ids = keep.length ? keep.map((id) => `'${id}'::uuid`).join(',\n    ') : 'null';
  const sql = `-- US-056: portals now go on blue and orange, and boxes can be blue or orange cubes (physics version ${SIM_VERSION}).
-- Runs on levels with any blue or orange were recorded with older physics. Every live run on those levels
-- was replayed under version ${SIM_VERSION} (scripts/recheck-runs.ts) on ${new Date().toISOString().slice(0, 10)}:
-- ${keep.length} still finish in exactly their leaderboard time and move to version ${SIM_VERSION}; ${drop.length} did not.
-- Any other older run on those levels (including one sent after the check) is removed.
-- Blue or orange: a tile of kind 3 or 4, a side coloured 3 or 4, a dispenser of liquid 1 or 2, or a box with paint.
create temporary table colour_levels as
select g.id from public.global_levels g
where exists (
    select 1 from jsonb_array_elements(g.data -> 'tiles') t
    where (t ->> 2)::int in (3, 4)
       or (jsonb_typeof(t -> 4) = 'array' and exists (select 1 from jsonb_array_elements(t -> 4) s where s::text in ('3', '4')))
  )
  or exists (
    select 1 from jsonb_array_elements(g.data -> 'objects') o
    where (o ->> 'kind' = 'dispenser' and (o ->> 'liquid')::int in (1, 2))
       or (o ->> 'kind' = 'box' and o ? 'paint')
  );

update public.runs set replay = jsonb_set(replay, '{sim}', '${SIM_VERSION}')
where level_id in (select id from colour_levels)
  and (replay ->> 'sim')::int < ${SIM_VERSION}
  and id in (
    ${ids}
  );

delete from public.runs
where level_id in (select id from colour_levels)
  and (replay ->> 'sim')::int < ${SIM_VERSION};

drop table colour_levels;
`;
  writeFileSync(process.argv[sqlAt + 1], sql);
  console.log(`wrote ${process.argv[sqlAt + 1]}`);
}
