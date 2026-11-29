-- US-056: portals now go on blue and orange, and boxes can be blue or orange cubes (physics version 5).
-- Runs on levels with any blue or orange were recorded with older physics. Every live run on those levels
-- was replayed under version 5 (scripts/recheck-runs.ts) on 2026-11-29:
-- 10 still finish in exactly their leaderboard time and move to version 5; 0 did not.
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

update public.runs set replay = jsonb_set(replay, '{sim}', '5')
where level_id in (select id from colour_levels)
  and (replay ->> 'sim')::int < 5
  and id in (
    '027b8153-f416-4836-9ab9-16bb86068e7d'::uuid,
    'a56d88e1-082e-4143-a9fc-98c2a6d9fb3a'::uuid,
    '2a2e7bfd-6eff-4439-8786-92e605da7287'::uuid,
    '9dcb4da0-fd94-44af-858c-27abfdf9bc00'::uuid,
    '31b44496-dcdf-48db-9296-15023e016426'::uuid,
    '5aed791a-3c3a-433c-bce2-170b4f935465'::uuid,
    'd6653faa-f186-4431-8b06-5741e1fad81a'::uuid,
    'fb8310dd-259b-434b-a8b0-5867e1a8bd1a'::uuid,
    '66affe81-9d50-40cf-aff1-fbc6c8d63f2c'::uuid,
    'bca9b723-dd08-4561-a4ec-672bc89112b5'::uuid
  );

delete from public.runs
where level_id in (select id from colour_levels)
  and (replay ->> 'sim')::int < 5;

drop table colour_levels;
