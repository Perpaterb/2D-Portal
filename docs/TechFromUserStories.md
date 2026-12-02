# 2dholes: Technical log by user story

Stack: TypeScript, Vite, HTML Canvas 2D, no runtime dependencies. Tests: Vitest (unit, config parity)
and Playwright (end-to-end, smoke). Hosted on GitHub Pages under `/2D-Portal/`.

Layout:
- `src/sim/` the deterministic simulation (no DOM, no floats in state); must stay runnable on the server
- `src/app/` the browser app: router, menu, editor, play screen, renderer, storage, UI helpers
- `tests/unit/` simulation, replay and config-parity tests
- `tests/e2e/` end-to-end tests through the built site, titled with story IDs; `smoke.spec.ts` is `@smoke`
- `scripts/smoke.sh` smoke suite against any URL (`--verify-fails` proves it can go red)
- `scripts/story-coverage.mjs` reports which stories have an E2E test

---

## US-001 Main menu
Hash router (`#/` menu, `#/edit/<id>` editor) with screen mounting and cleanup. Menu lists levels newest first
with edited date (`DD MMM YYYY, HH:MM`, locale independent), playable badge and best time; rename / duplicate /
delete use custom modals (delete confirms). Global levels panel is a placeholder until US-022.
Files: `src/app/router.ts`, `src/app/main.ts`, `src/app/menu.ts`, `src/app/ui.ts`, `src/app/style.css`, `index.html`.
E2E: `tests/e2e/menu-editor.spec.ts` (US-001).

## US-002 Local persistence
`localStorage` per level (`2dholes.level.<id>`) plus an index; editor autosaves 250 ms after each change and on
leaving. All reads and writes are wrapped; a failed save shows a toast.
Files: `src/app/storage.ts`, `src/app/editor.ts`. E2E: US-002 (reload keeps tiles), US-018 (best survives reload).

## US-003 Infinite canvas
Tiles are a sparse map keyed by `cellKey(cx, cy)` (about a million cells each way). Middle-drag pans, wheel zooms
about the cursor; the renderer draws only visible cells (or iterates the map when that is smaller).
Files: `src/sim/fixed.ts`, `src/app/editor.ts`, `src/app/render.ts`. E2E: US-003 (pans 4800 px, builds there).

## US-004 Placing tiles and objects
Toolbar with keyboard shortcuts, drag-paint walls (cells interpolated between mouse samples), right-drag erase,
snapshot undo / redo, snap toggle (remembered per browser). Walls and doors always use the grid; with snap off
other objects keep the exact pixel. Mouse-to-world uses the canvas size measured at event time, and the
properties panel floats over the canvas (fixes clicks landing three cells off after the panel opened).
Files: `src/app/editor.ts`, `src/app/render.ts`, `src/app/style.css`. E2E: US-004.

## US-005 Wiring by channel
Eight colour channels; plates, doors and dispensers carry `channel`. Properties panel edits channel, and for
dispensers liquid, default on / off, direction and cap (10 to 400).
Files: `src/sim/level.ts`, `src/app/editor.ts`, `src/app/render.ts`. E2E: US-005.

## US-006 Play and Esc
`checkPlayable` (exactly one start, at least one finish) drives the Play button and its tooltip. Play builds a new
`Sim` from the saved level; Esc / Stop returns to where play started. Finish overlay shows the time.
Files: `src/sim/level.ts`, `src/app/play.ts`, `src/app/editor.ts`. E2E: US-006; unit: `tests/unit/replay.test.ts`.

## US-007 Movement
Fixed 60 Hz tick, integer sub-pixel units (256 per px). Run acceleration and friction, coyote time, jump buffer,
short hop. Axis-separated movement that only collides with cells / boxes fully ahead of the leading edge.
Files: `src/sim/sim.ts`, `src/sim/fixed.ts`. Unit: `tests/unit/sim.test.ts`; E2E: `tests/e2e/gameplay.spec.ts`.

## US-008 Portal gun
1 px ray march from the player, resolving diagonal corner crossings; portals are two tiles long on a portal-able
face with empty cells in front and no overlap with the other portal. Clicks are queued with the aim at the moment
of the click, one shot per tick (fixes fast click-then-move firing at the wrong spot).
Files: `src/sim/sim.ts` (`firePortal`, `placePortal`), `src/app/play.ts`. Unit + E2E.

## US-009 Portal physics and speed cap
Linked portals open a hole in their wall cells for bodies aligned with the mouth; crossing the face plane maps
position and velocity through an exact integer matrix (reflect for same facing, identity for opposite, 90 degree
rotation otherwise), clamps to fit the exit, then clamps speed to `MAX_SPEED` (20 px/tick per axis). Movement is
sub-stepped at 8 px so nothing tunnels. Closing a portal pushes stuck bodies back out.
Files: `src/sim/sim.ts`. Unit: transform for all 16 pairs, wall walk-through, floor fling, endless fall at the cap,
liquid through portals; E2E: walk through a wall portal.

## US-010 Boxes
E grabs the nearest box within 56 px; held boxes spring to a point 44 px along the aim, collide with walls and
boxes, drop if pulled more than 110 px away. Firing is ignored while holding. A held box never passes a portal on
its own; it is carried across when the player goes through (fixes the box going first and being dropped).
Files: `src/sim/sim.ts`. Unit: pick up / drop / no firing, wall stop, carried through a portal, stand on a box; E2E.

## US-011 Pressure plates
Sensor strip at the plate; pressed by the player or any box (held or not).
Files: `src/sim/sim.ts`, `src/app/render.ts`. Unit + E2E.

## US-012 Multi-lock doors
Channel is active when it has plates and all are pressed; doors open while active and close when not, unless the
player or a box overlaps the door cell. Liquid inside a closing door is removed.
Files: `src/sim/sim.ts`. Unit: multi-lock, never closes on a box, blocks when shut; E2E: opens, then relocks.

## US-013 Dispensers
Dispenser on = default XOR channel active. Emits every 2 ticks with seeded integer spread; per-dispenser FIFO and
`alive` count; above the cap the oldest of its liquid is removed. `poured` counts every particle (informational).
Files: `src/sim/sim.ts`. Unit: cap keeps pouring and removes oldest, flipped off keeps liquid; E2E: cap 10, off-by-default dispenser.

## US-014 Liquid physics and painting
Particles are 4 px bodies with gravity and portal travel. On hitting a wall face whose colour (paint, else base
white / dark) differs, the face is painted and the particle is removed; white on a white wall clears paint. Same
colour: the particle rests; resting particles sharing a 4 px cell nudge sideways so liquid spreads.
Files: `src/sim/sim.ts`, `src/app/render.ts`. Unit + E2E (blue, orange, white all paint in one level).

## US-015 Blue gel
Ground paint priority orange > blue. On blue: acceleration 12, friction 2 (normal 128 / 160) for player and boxes.
Files: `src/sim/sim.ts`. Unit: slide distance; E2E: stands on blue and keeps sliding after release.

## US-016 White paint
`isPortalable` = white wall or white-painted face; blue / orange on a white wall stays portal-able.
Files: `src/sim/sim.ts`. Unit; E2E: dark floor refuses a portal, then takes one once painted white.

## US-017 Orange paint
Hitting an orange face faster than 2 px/tick reflects that velocity component at 90 percent.
Files: `src/sim/sim.ts`. Unit: box bounces; E2E: box dropped onto orange bounces.

## US-018 Speedrun timer
Timer is the tick count from level start (`mm:ss.mmm`). It starts with the level, not on first input, so waiting
for liquid to settle costs time. Best per level saved with its replay and level hash; an edited level has no best.
Files: `src/sim/replay.ts` (`formatTicks`), `src/app/play.ts`, `src/app/storage.ts`, `src/app/menu.ts`. E2E.

## US-019 Deterministic physics and replay files
All state is integers within 2^53; only `+ - *`, truncating division, `isqrt` (corrected `Math.sqrt`) and a 32-bit
PRNG seeded from the level hash. Level hash is FNV over canonical JSON. Replays are run-length encoded
`[count, bits, aimX, aimY]` runs tied to level hash and `SIM_VERSION`; `runReplay` re-simulates from scratch and is
the source of the time. Live finishes re-verify their own replay before saving. Save / load replay files; loading
checks the level version.
Files: `src/sim/fixed.ts`, `src/sim/level.ts`, `src/sim/replay.ts`, `src/app/play.ts`, `src/app/editor.ts`.
Unit: same inputs same hash, one changed input changes the hash, integer-only state, record / replay identical,
lying `ticks` ignored, wrong version rejected, damaged files rejected. E2E: the browser's replay re-run in Node
gives the same finish tick and the same state hash as Chromium; watch and load-from-file show the same time.

## US-020 Ghosts (changed: global levels only)
First built as a personal-best ghost plus "race a replay file"; on request both were removed so ghosts exist only on
global levels (US-029). Local play keeps best times, and saving, loading and watching replays.
Files: `src/app/play.ts`, `src/app/editor.ts`, `src/app/menu.ts`. E2E: local replays still reproduce, and local play
has no ghosts and no ghost panel (`tests/e2e/gameplay.spec.ts`).

## US-026 Seeing through portals
Rendering only. `portalview.ts` (DOM free) holds the geometry: `teleportAffine` (same maths as the sim teleport, in
pixels) and its inverse `viewAffine`; `visibleSpans` samples 24 rays from the player's head to the portal mouth and
keeps the unblocked runs; `viewWedge` builds the cone from each visible span out past the face. `render.ts` now splits
`drawScene` (one copy of the world) from `drawPortalViews`, which clips to each wedge, fills it, applies `viewAffine`
and draws the scene from beyond the other portal, then a faint portal-colour tint and the mouth on top. One level
deep: `drawScene` never draws views. Tile and backdrop drawing take a world rectangle so rotated and mapped views only
draw what they cover.
Files: `src/app/portalview.ts` (new), `src/app/render.ts`, `src/app/editor.ts` (new rect API).
Unit: `tests/unit/portalview.test.ts` (inverse for all 16 facing pairs, behind-the-face mapping, open / half / fully
blocked line of sight, eye behind the face). E2E: `tests/e2e/portals.spec.ts` reads canvas pixels: the exit beside
the right portal appears inside the left wall only once both portals exist; one portal draws no view.

## US-027 Seamless passing through
`crossings` finds bodies whose centre is in front of a mouth but whose back part is behind it; `drawScene` draws a
copy through `teleportAffine`, clipped to the exit mouth's front, while the wall hides the part behind the entry. The
sim records the facings of the player's last portal (`lastPlayerTeleport`, cosmetic, not hashed); the play camera
composes its orientation with the inverse portal matrix (`orientationAfterTeleport`) so the screen does not jump,
then eases angle and flip back to upright over 350 ms. Aim undoes zoom and orientation (`screenOffsetToWorld`).
`window.__holes.cam` and `.views` expose the camera and wedge count for tests.
Files: `src/app/portalview.ts`, `src/app/render.ts`, `src/app/play.ts`, `src/app/router.ts`, `src/sim/sim.ts`.
Unit: crossing detection, motion keeps its screen direction for all 16 pairs, aim round trip under turned and flipped
views. E2E: a box resting 8 px into the left wall shows coming out of the right portal (pixels); floor-to-wall fall
turns the view about a quarter turn and is upright again within 600 ms.

## US-028 Portal magnetism
`Sim.magnetise`: for an airborne player or box moving into a portal (at least 1 px/tick), within 4 tiles in front and
1.5 tiles of the centre line, if the body would clip the mouth edge it is slid sideways (through normal collision)
just enough to fit, at a speed timed to finish before its leading edge reaches the face (1 to 8 px/tick). Velocity is
never changed, so flings keep their momentum and aligned bodies are untouched; an earlier velocity-based version left
sideways drift after the portal and broke the endless-fall test, so it was replaced. Liquid never calls it.
`SIM_VERSION` is now 2, so older local bests and replay files are no longer accepted.
Files: `src/sim/sim.ts`. Unit: `tests/unit/sim.test.ts` (pulled in vs the same fall missing with it disabled; no pull
when rising, too far off, or already aligned; momentum unchanged; liquid never passed in). E2E: a short hop beside a
floor portal falls into it.

## Backend overview (US-021 to US-025, US-029)
Supabase. `supabase/migrations/20261117000000_global_levels.sql`: `global_levels` (keyed by the admin's local level
id as `source_id`), `runs` (unique per level and name, `ticks` only ever written by the server) and `admin_attempts`.
Row-level security on all three; the public can read levels and runs, writes are revoked from `anon` /
`authenticated`, and `admin_attempts` is invisible to them. All writes go through one Edge Function,
`supabase/functions/api/index.ts` (`verify_jwt = false` in `supabase/config.toml`, so the public key works; access is
checked inside). The function imports the game's own physics, bundled from `src/server/entry.ts` by
`vite.sim.config.ts` into `supabase/functions/api/_generated/sim.js` (built, not committed). The page talks to it
through `src/app/global.ts` with only the public URL and anon / publishable key (`VITE_SUPABASE_URL`,
`VITE_SUPABASE_ANON_KEY`).
Local stack: `scripts/supabase-local.sh` starts Supabase in Docker, builds the bundle, serves the function with a
test password and exports the env; `npm run test:server` (`tests/server/api.test.ts`, black box over HTTP) and
`npm run test:e2e` use it. CI does the same on GitHub's runners.

## US-021 Admin unlock
"Unlock admin" sends the password to the function, which compares SHA-256 digests in constant time and logs the
attempt. More than 5 failures from one address in 15 minutes (address from `cf-connecting-ip`, else the last
`x-forwarded-for` hop, which the client cannot forge), or 50 overall, refuses with 429. The password is kept in
`sessionStorage` (this tab only) and sent with each admin call; a "Wrong password" reply locks again. Upload parses
and checks the level server side, inserts or updates by `source_id`, and clears the leaderboard only if the level
hash changed.
Files: `supabase/functions/api/index.ts`, `src/app/global.ts`, `src/app/menu.ts`, `src/app/style.css`.
Server tests: password checked, lockout even with the right password, unplayable refused, update keeps or resets.
E2E: wrong password toast, unlock, add, up-to-date state, survives reload, Lock hides admin buttons.

## US-022 Global levels are play-only
Global levels are fetched with their data and opened straight into play mode; Esc returns to the menu. There is no
route from a global level to the editor. Server tests: public reads work, direct inserts and deletes are refused.

## US-023 Admin delete
`delete-level` (cascades to runs) and `delete-run`, both behind the password; buttons only render while unlocked.
Server test: wrong password refused, entry then level removed. E2E: remove an entry and then the level from the menu.

## US-024 Replay-verified leaderboard
Only the replay is sent. The function rejects other level versions (409), more than 5 minutes of input, and replays
that do not finish, then re-runs the replay with the bundled sim and stores the computed ticks; a slower run never
replaces a name's best. Rank is the count of faster runs plus one. Arcade name entry (`src/app/arcade.ts`): 8 slots,
Up / Down cycle, Left / Right move, typing works, Enter submits, last name remembered; rules shared in
`src/sim/names.ts`. Menu shows the record and a Top 10 with Watch.
Measured: a busy level costs about 0.3 s of CPU per minute of play, so 5 minutes fits the function's 2 s CPU limit.
Unit: `tests/unit/names.test.ts`. Server tests: lying `ticks` ignored, best per name, refusals. E2E: two runs ranked
1 and 2 with the server's time, record in the menu, watching a leaderboard replay shows the same time.

## US-029 Ghost panel
While playing a global level, the left panel lists the top 10 with a colour dot, rank, name, time and an eye. Opening
an eye fetches that replay (cached), starts a ghost sim fast-forwarded to the current tick, and draws it in its row's
colour with a name tag; R restarts every ghost with the run. Eyes are saved per level in `localStorage`
(`2dholes.eyes.<id>`). After submitting, the panel refreshes from the server. `window.__holes.ghosts` exposes them.
Files: `src/app/play.ts`, `src/app/render.ts`, `src/app/router.ts`, `src/app/style.css`.
E2E: eyes start closed, two ghosts in two colours both running, name tag pixels in the ghost's colour above it, eyes
remembered next time, closing one removes only that ghost.

## US-025 Live on GitHub Pages (in progress)
`.github/workflows/pages.yml` on push to `main`: test (unit, server and E2E against a local Supabase), then
`backend` (checks the secrets exist, links the project, `db push`, copies `ADMIN_PASSWORD` into function secrets
from a temporary env file, builds the sim bundle, deploys `api`), then `deploy` (checks the public variables, builds
the site with them, publishes Pages), then `smoke` against the live URL. One deploy at a time, never cancelled.
`.github/workflows/ci.yml` runs the same tests on other branches and never deploys. Config-parity tests check the job
order, that the page build never sees the admin password or a service key, `verify_jwt`, and the RLS / revoke rules.
Smoke (`tests/e2e/smoke.spec.ts`, `@smoke`): build, play and time a local level; reach the global server and open a
global level when one exists.
Files: `.github/workflows/pages.yml`, `.github/workflows/ci.yml`, `scripts/smoke.sh`, `tests/e2e/smoke.spec.ts`,
`tests/unit/config.test.ts`, `vite.config.ts`, `playwright.config.ts`.
First deploy (17 Nov 2026, run 44052563978): test, backend and smoke passed. The Pages publish was first refused
because the `github-pages` environment only allowed `game-core` (the default branch when Pages was turned on); `main`
was added as an allowed deployment branch and `main` made the repository default, then the failed jobs re-ran green.
Checked by hand on the live site: page loads, public read of `global_levels` returns 200, a wrong admin password
gets 401 "Wrong password" (so `ADMIN_PASSWORD` reached the function), anonymous inserts get 401.

Fix (18 Nov 2026): the live site doubled the API path (`/rest/v1/rest/v1/...`, `/rest/v1/functions/v1/api`) because
the stored project URL ended in `/rest/v1`; `src/app/global.ts` now strips it. The smoke test had passed because the
menu showed "No global levels yet." before the first query; the panel now shows a loading line, then the list or an
error (`global-error`), and `tests/e2e/smoke.spec.ts` waits for the answer and fails on the error (checked red
against a build with the doubled path). Files: `src/app/global.ts`, `src/app/menu.ts`, `src/app/style.css`.

## US-030 Timer starts on the first action
`Sim.started`: `step()` returns without touching anything (no tick, no switches, dispensers or physics) until an
input carries an action bit (move, jump, use, fire); aim alone does not count. `started` is in `stateHash`.
`SIM_VERSION` 3, so older replays and local bests are refused or ignored. The play loop only records and steps ghosts
once the sim has started, and `stepGhost` skips any idle lead-in in a ghost's replay so it sets off with the player.
HUD shows "Move, jump or shoot to start the clock" until then. The server needs no change beyond the rebuilt bundle.
Files: `src/sim/sim.ts`, `src/app/play.ts`, `src/app/style.css`.
Tests: `tests/unit/start-and-blocks.test.ts` (idle ticks change nothing, aim alone does not start, waiting first
gives the same time from the replay, old physics refused). Physics unit tests use `live()` (a started sim) from
`tests/unit/helpers.ts`. E2E: `startClock()` in `tests/e2e/helpers.ts` checks the frozen 00:00.000 state and then
starts with E; the ghost test checks ghosts wait at tick 0; the slower leaderboard run now waits on the clock.

## US-031 Q restarts
Q joins R in the play key handler; hints updated. Files: `src/app/play.ts`. E2E: `tests/e2e/editor-tools.spec.ts`.

## US-032 Rectangle select, duplicate and move
Select tool: dragging on empty space draws a cell-aligned area; edges and corners resize it (cursor hints); dragging
inside lifts the content into a floating layer (`float`: base snapshot + relative tiles/objects) that is re-stamped
onto the base at each new offset, so what it passes over is restored. Ctrl+D or the panel button copies the content
(not the start, ids renumbered, channels kept) into a new floating selection beside it. Delete removes, Esc lets go,
undo/redo clear the selection. Files: `src/app/editor.ts`, `src/app/router.ts` (debug hook `area`, `floating`).
E2E: `tests/e2e/editor-tools.spec.ts`.

## US-033 Painted blocks
Tile kinds `BLUE_BLOCK` 3, `ORANGE_BLOCK` 4, `WHITE_BLOCK` 5 (`blockPaint(kind)`), accepted by `parseLevel`. The sim
stores them as dark walls with that paint on all four faces, so every paint rule applies unchanged. The editor draws
their faces in the paint colour. Tools B / O / W. Files: `src/sim/level.ts`, `src/sim/sim.ts`, `src/app/render.ts`,
`src/app/editor.ts`, `src/app/style.css`. Unit and E2E tests as above.

## US-034 Toolbar order
Select and Erase first, then a divider; Erase uses an inline SVG trash can. Files: `src/app/editor.ts`,
`src/app/style.css`.

## US-035 Objects can't overlap
`blockedBy()` compares editor outlines (`objectBounds`); placement is refused with a toast (a new start may replace
the old one), single-object drags stop short, and area moves or duplicates only land where floating objects clear
every object outside the selection. Files: `src/app/editor.ts`.

## US-017 (changed) Lossless orange bounce
Orange now reverses the velocity component exactly (`-v`) instead of keeping 90%. Unit test checks repeated bounces
return to the same height; it fails with the old 90% rule. Files: `src/sim/sim.ts`.

## US-010 (added) Held boxes can't be flung
A held box's velocity is clamped per axis to the player's velocity ± `HOLD_REL_SPEED` (the run speed), so swinging
the aim and letting go does not throw it. Unit test fails with the old rule (box at 20 px/tick).

## US-036 Wall pop-out
One `wall` tool replaces the separate wall and block tools. Its pop-out (`wall-flyout`) steps through shape (full,
one side, slope), then side or rotation, then colour (white, dark grey, blue, orange); the button shows an SVG of the
current setting and a label like "White top side". Saved in `localStorage` (`2dholes.wall`). Keys 1, 2, B, O pick
full white, dark, blue, orange; Esc or a canvas click closes the pop-out. The old white block (kind 5, never
deployed) is gone: a white wall is the white block. Files: `src/app/editor.ts`, `src/app/style.css`.
E2E: `tests/e2e/walls.spec.ts`.

## US-037 Per-side colours
Level tiles are `[cx, cy, colour, shape?, sides?]` (`Tile`, `TileInfo`, `tileInfo`, `tileTuple`, `normaliseTile`,
`sideColour` in `src/sim/level.ts`); sides equal to the tile colour are dropped so one look always saves one way, and
old three-entry tiles are unchanged. A one-side wall recolours that side of whatever is there, or makes a dark block.
The sim keeps `faceBase` (WHITE or DARK per face where it differs from the cell) and seeds `paint` with blue/orange
sides; `baseOf()` feeds painting and `isPortalable()`. Drawing goes through a `FaceLook` (editor: from the level;
play: from the sim, so liquid shows). Files: `src/sim/level.ts`, `src/sim/sim.ts`, `src/app/render.ts`,
`src/app/editor.ts`. Unit: `tests/unit/slopes.test.ts` (US-037 block). E2E: `tests/e2e/walls.spec.ts`.

## US-038 45° slopes
Shapes 1..4 put the sloped face towards `SLOPE_NORMALS` (up-left, up-right, down-right, down-left); a slope's
"open" sides share one paint key (`hypFace`). Collision: full-cell checks skip slope cells; `moveAxis` then runs
`slopeContact()`, which finds the first touch on a flat side or the sloped face exactly in integers (the gap to the
45° line closes one sub-unit per sub-unit of travel). A body never gets snapped out of a slope it already overlaps.
`moveBody`: a sideways move stopped by a sloped face continues along it (up a ramp, or along a ceiling slope); a
grounded body walking downhill is held to the slope by probing down; landing on a floor slope records `groundSlope`.
Boxes and liquid get a downhill push (`SLOPE_ACCEL`), the player only on blue (otherwise normal grip). Orange on a
sloped face reflects the velocity in the 45° line (`reflectOff`: v - (v.n) n, exact, no speed lost). Shots stop at a
slope point by point (`insideSlope`); a flat side takes a portal like any wall, the sloped face refuses one until
US-039. Known approximation: line-of-sight for the see-through portal views still treats a slope cell as solid.
Files: `src/sim/sim.ts`, `src/sim/level.ts`, `src/app/render.ts`. Unit: `tests/unit/slopes.test.ts` (walk up, walk
down staying grounded, box slides, plain vs blue, liquid runs down, orange throws sideways at full speed, 18,000
random-input ticks never inside a slope, portal on a flat side but not the sloped face); each was checked to fail
with its mechanism removed. E2E: `tests/e2e/walls.spec.ts` (walk up an editor-built slope to the finish).

## US-039 Portals on slopes
Portals now carry vector geometry (`px, py` centre, integer normal `nx, ny`, tangent `(-ny, nx)`, `half`, `ang` in
45° steps, and the `cells` they open), so flat and diagonal portals share `portalDepth`, `portalAlong`, `aligned`,
`inMouth`, holes, teleport, magnetism and unsticking. A diagonal portal (`n` 4..7, `makeDiagonalPortal`) sits on the
white sloped faces of two same-shape slopes in a line, centred on the grid corner between them, needs open cells in
front, and opens both slope cells plus the wall cells behind them while a body is in its mouth. `portalMatrix(angIn,
angOut)` is fixed point (`MAT_ONE` = 65536, sqrt 1/2 = 46341): same facing mirrors in the face, otherwise rotate by
(out - in + 180°); 90° steps stay exact integers, so flat portals behave exactly as before. A shot that reaches a
slope's sloped face calls `placeDiagonal`. Drawing works in each portal's own frame (`faceAxes`), so the mouth, the
see-through wedges, the phantom clip and the eased camera turn work at 45°; `orientationAfterTeleport` takes angles.
Files: `src/sim/sim.ts`, `src/app/portalview.ts`, `src/app/render.ts`, `src/app/play.ts`.
Unit: `tests/unit/diagonal.test.ts` (placement and refusals, both directions through with speed kept to rounding,
magnetism, view inverse, camera turn), each checked to fail with its mechanism removed; `tests/unit/sim.test.ts`
covers all 64 facing pairs. E2E: `tests/e2e/diagonal.spec.ts` (portal on an editor-built ramp, walk in, come out of
a wall portal turned 45°, view eases upright).

## US-013 (added) Level liquid limit and cheaper liquid
`LEVEL_LIQUID_CAP` = 200 live drops per level (`liquidAlive`); past it the oldest drop anywhere goes. A dispenser's
own cap now tops out at `MAX_CAP` = 200; older levels with caps up to 400 still load, clamped. Cost work, all aimed
at the server's 2 s CPU limit for checking a 5-minute replay:
- Resting drops sleep (`asleep`, `restKey`): skipped until the face they rest on is repainted (`wakeFace`), a door
  or portal changes (`wakeAll`), and the faces they hold are indexed in `sleepers`.
- Spreading only moves drops that are still awake, and only onto a free 4px spot (else they stay and can settle);
  spots held by sleeping drops are kept in `restingSpots` rather than rebuilt each tick.
- Drops move in one sweep per tick (no sub-steps), with an open-air shortcut when every cell they could touch is empty.
- A flat `grid` (Uint8Array over the level's bounding box) answers "what is in this cell" for collisions; cells
  outside are empty, so levels stay endless (a level spread over more than 4 million cells falls back to the maps).
- Blue drops settle a little sooner on flat ground (sliding friction 12, was 4; the paint is still as slippery).
Measured (cold process, median, the real server bundle, this machine): 5-minute runs with four dispensers at
cap 200 went from about 6 to 8 s to 1.1 s on a flat level and 2.4 s with slopes; eight dispensers with slopes 2.0 s.
Files: `src/sim/sim.ts`, `src/sim/level.ts`. Unit: `tests/unit/liquid.test.ts` (level limit, oldest goes first, legacy
cap clamps, settled pool sleeps on the floor and wakes to repaint; checked to fail with waking removed).
Verify budget: `runReplay(level, replay, budget?)` checks the clock every 60 ticks and returns `outOfTime`; the
`api` function passes 1.5 s (`VERIFY_BUDGET_MS` env overrides it, 100 ms in local testing via
`scripts/supabase-local.sh`) and answers 422 "too long to verify". Files: `src/sim/replay.ts`,
`supabase/functions/api/index.ts`, `scripts/supabase-local.sh`. Unit: `tests/unit/replay.test.ts` (fake clock).
Server: `tests/server/api.test.ts` (eight dispensers over ramps, a 4.5-minute run of about 1.5 s gets the 422, 15 times the budget so a fast CI machine cannot slip under it as the first version did; checked red with a 100 s budget).
`tests/unit/replay.test.ts`: "one different input changes the state" now compares right after the changed tick,
because with settling liquid two runs can legitimately meet again later (they did, at tick 218).

## US-040 Admin sets the order of global levels
Migration `supabase/migrations/20261118000000_global_order.sql` adds `global_levels.position` (backfilled newest
first, as the list was shown before), defaulting from a sequence so new levels go to the bottom, and
`move_global_level(level_id, step)`: swaps a level with its neighbour under a table lock, callable only by the
service role. The `api` function's `move-level` action checks the admin password and the step (-1 or 1) and calls
it. The page lists by `position` and, while unlocked, shows ▲ ▼ on each global row (disabled at the ends).
Deleting needs nothing extra: gaps in the numbers never show, and moves swap with the nearest neighbour.
Files: `supabase/functions/api/index.ts`, `src/app/global.ts` (`moveGlobalLevel`), `src/app/menu.ts`,
`src/app/style.css`. Server: `tests/server/api.test.ts` (bottom insertion, moves, top end, wrong password, bad step,
direct RPC and direct write refused). E2E: `tests/e2e/global.spec.ts` (arrows, update keeps place, a second visitor
sees the order, delete then move); checked red with the list sorted newest first again.

## US-041 My result on each global level
Finishing a global level stores this browser's best under `2dholes.best.global.<id>` with the same `offerBest`
used for local levels, keyed to the level hash, so an admin change hides it. The finish screen now shows the best
line on global levels too, above the name entry. The menu row reads it by the hash the list already returns
(`bestTicksForHash`) and shows "Completed" and "Your best". Files: `src/app/storage.ts`, `src/app/play.ts`,
`src/app/menu.ts`. E2E: `tests/e2e/global.spec.ts` (finish without submitting, slower run keeps the best, reload,
admin update clears it); checked red with the global best not saved.

## US-045 Thumbnails
`src/app/thumbnail.ts`: `levelBounds` boxes every tile and object; `drawThumbnail` fits the level into a 120 × 68
canvas with the editor's own `drawTiles` and `drawLevelObject`, then adds a dot for the start and the finish
(their markers are too thin to read that small). My levels rows show it (`src/app/menu.ts`, `src/app/style.css`).
E2E: `tests/e2e/thumbnails.spec.ts` (empty level is plain, a room shows the start's green, editing changes the
picture); checked red with the thumbnail left blank. Global and request rows: with US-042 and US-047.

## US-042 Global levels page
`src/app/globalpage.ts` (route `#/global` and `#/global/<folder id>` in `src/app/main.ts`): breadcrumb path,
the folder's folders then levels, an "Up to ..." row, Play, Top 10 (Watch, admin remove), the record, "by AUTHOR",
and US-041's Completed and best. Level data (for thumbnails) and top 10s load only for the levels on screen
(`getGlobalLevelsData`, in chunks of 40). The menu keeps a Global levels panel with one button
(`open-global`). The admin button is shared (`src/app/adminui.ts`). E2E: `tests/e2e/global.spec.ts` (US-042).

## US-043 Folders (admin)
Migration `supabase/migrations/20261119000000_global_folders.sql`: `global_folders` (parent, name, position
from the same sequence), `global_levels.folder_id`, and `place_global_item(kind, id, folder, before)`, which
locks both tables, refuses a folder going into itself or below itself (walks up the parents), then renumbers
that folder's items of the same kind with the moved one before `before` (or at the end).
`delete_global_folder` moves the folder's levels and folders to its parent first. The `api` function's `move`,
`create-folder`, `rename-folder` and `delete-folder` actions check the admin password. The page uses HTML drag
and drop (admin only): a level dropped on a level goes before it; anything dropped on a folder goes in, except a
folder dropped on another's top 30 %, which goes before it; the up row, a breadcrumb or the end zone move into
that folder at the end. Server: `tests/server/api.test.ts` (nesting, in, out, reorder, loop refused, delete
moves up, rename, direct writes and RPCs refused). E2E: `tests/e2e/global.spec.ts` (all of it by real drags, a
second visitor sees the same, nothing draggable for them).

## US-044 Global search
Filters the already-loaded folders and levels by name (case-insensitive) in `src/app/globalpage.ts`; results show
"Global › ..." paths. E2E: `tests/e2e/global.spec.ts` (US-044).

## US-046 Anyone can submit a level
"Submit to global" on every playable level in My levels (`src/app/menu.ts`) sends this browser's best run on
that exact version (`getBest`, hash-matched) with the level, its name and the player's name. The `api` function's
`submit-level` parses and checks the level, re-runs the replay within the verify budget, and caps waiting
requests at 10 per address (`level_requests`, readable only by the service role). "Add to global", "Update
global" and the `upload` action are gone. Server and E2E: as US-047.

## US-047 Submission queue (admin)
`list-requests` (with the level data, for thumbnails and play-testing), `approve-request` (the
`approve_level_request` function moves it into `global_levels` at the bottom of the top folder, empty
leaderboard), `reject-request`. The page shows "Requests (n)" while unlocked; play test runs it as a local
level with no id, so nothing is saved or submitted. Server: `tests/server/api.test.ts` (submission rules, the
cap of 10, queue order, approve and reject, private queue). E2E: `tests/e2e/global.spec.ts` (US-046 US-047).

## US-048 Global levels can't be changed
No action writes a global level's data after approval; `rename-level` changes only its name, which is not part of
the level hash, so the leaderboard stays. Server and E2E: rename keeps the leaderboard, `upload` is unknown.

## US-049 My name, asked once
`src/app/player.ts`: `askName` (first visit, repeats until a usable arcade name), `playerButton` ("Playing as
NAME", click to change), stored as before under `2dholes.name` (`src/app/arcade.ts`, now just that). Finishing a
global level submits straight away under the name (`src/app/play.ts`); the arcade letter picker is gone.
E2E: `tests/e2e/global.spec.ts` (first visit asks, bad names refused, remembered; leaderboard uses the name;
changing it). `tests/e2e/helpers.ts` `freshApp` presets a name (and reloads) so other tests are not covered by the
question.

## US-045 (continued)
Global rows and request rows show thumbnails too (`src/app/globalpage.ts`); thumbnails are sized in CSS so they
shrink on phones.

## US-050 Blue builds speed
`src/sim/sim.ts`: on blue ground a held direction adds `SLIP_ACCEL` (12) a tick up to `MAX_SPEED` (20 px/tick)
instead of stopping at `RUN_SPEED`; off blue nothing changed (overspeed still bleeds by 24 a tick on normal
ground). `SIM_VERSION` 4, with `SAME_WITHOUT_BLUE` = [3]: `levelUsesBlue` (`src/sim/level.ts`: blue block,
blue side, blue dispenser) and `physicsMatch` (`src/sim/replay.ts`) let a version 3 replay through on a level
with no blue, since it plays identically there. `parseReplay(raw, level?)` takes the level wherever there is one
(best times, leaderboard replays, ghosts, loaded files, the server's two checks), and `runReplay` checks it too.
Migration `supabase/migrations/20261120000000_reset_blue_leaderboards.sql` deletes runs on global levels with
blue. Unit: `tests/unit/blue.test.ts` (to the cap and no further, dark stops at run speed, bleeds off gently,
what counts as blue, old runs kept or refused); `tests/unit/sim.test.ts` "blue floor is slippery" now builds speed
for 75 ticks, not 120, as the faster blue hit the room's wall (same assertion). Server: `tests/server/api.test.ts`
runs the migration with `psql` on seeded levels (DB_URL now exported by `scripts/supabase-local.sh`). E2E:
`tests/e2e/blue.spec.ts`. All checked red with the old blue (and the migration with blue sides missed).

## US-051 Portal view edge lines
`src/app/render.ts` `drawPortalViews`: after each view wedge is drawn, its two long sides (from the ends of the
visible stretch of the portal, away from the eye) are stroked in that portal's colour, 2 screen px wide; the
view itself is untouched. The lines are recorded in `lastViewEdges` and published as `window.__holes.viewEdges`
(`src/app/play.ts`, `src/app/router.ts`). E2E: `tests/e2e/portals.spec.ts` (US-051: two edges per view, both
portals, colour 40 px past the portal along each edge and none 40 px before it); checked red with the stroke
removed.

## US-052 Portals on blue and orange
`src/sim/sim.ts`: new `takesPortal(fk)` (base white, or painted white, blue or orange) is used by `isPortalable`
(flat portals) and `placeDiagonal` (sloped faces), so bare dark grey is the only face that refuses. Paint is
per face and only the mouth cells open, so bounce and slip around a portal are untouched. Unit:
`tests/unit/cubes.test.ts` (blue, orange and white walls, an orange side, dark walls painted by each liquid,
blue and orange diagonal portals, walking through a portal on orange, orange still bouncing a box beside a
portal, blue still building speed on a floor with a portal in it); checked red with the old white-only rule.

## US-053 Blue cube
`src/sim/level.ts`: `BoxObj.paint` (BLUE or ORANGE, absent for a plain box, so old levels keep their hash);
`canonicalLevel` and `parseLevel` carry and check it. `src/sim/sim.ts`: `Box.paint`; a blue cube skips ground
friction (slopes and air were already frictionless for boxes). Unit: `tests/unit/cubes.test.ts` (keeps sliding
where a box stops, stops dead at a wall, bounced by orange at full speed, slope speed within the cap, can be
picked up); checked red with friction put back.

## US-054 Orange cube
`src/sim/sim.ts`: `moveAxis` records `hitBody` when another body stopped the move; `hitOrange(b)` (used by every
bounce check in `moveBody`) is true for an orange face, or for an orange cube hitting anything but a body:
walls, slopes, closed doors and the portal-mouth edge. Held cubes move with bounce off, so they never bounce.
Unit: `tests/unit/cubes.test.ts` (keeps bouncing off the floor, full speed off a dark wall, off a door, 45° off a
slope, no bounce off another box, held stays held); checked red with the old orange-only check.

## US-055 Cube pop-out and visuals
`src/app/editor.ts`: the Box tool button opens a pop-out (`box-flyout`, buttons `fly-box-0/1/2`) like the Wall
one; the choice is kept in `localStorage` (`2dholes.box`) and shown on the button, key 5 picks the Box tool
with it, placed boxes carry `paint`, and the props title says Blue cube or Orange cube. `src/app/render.ts`:
`BOX_LOOK` frame and face colours by paint, used by `drawBox` in play, the editor and thumbnails;
`src/app/style.css` `.box-swatch` for the icons. `README.md` describes the cubes and the wider portal rule.

E2E for US-052 to US-055: `tests/e2e/cubes.spec.ts` (portals on blue and orange walls built in the editor and
none on dark grey; a thrown blue cube keeps its speed on a dark floor where a plain box stops; an orange cube
keeps bouncing; the pop-out, key 5, the remembered choice and both colours in the thumbnail). All but the dark
grey check went red with the sim rules and the cube colours taken back out.

## US-056 Leaderboards keep every run that still holds
`SIM_VERSION` 5. `SAME_WITHOUT_BLUE` became `OLDER_PHYSICS` in `src/sim/sim.ts` (version 3: differs on blue
and on colour; version 4: on colour), read by `physicsMatch` in `src/sim/replay.ts` with `levelUsesBlue` and the
new `levelUsesColour` (`src/sim/level.ts`: blue or orange block or side, blue or orange dispenser, coloured
cube). Unit: `tests/unit/cubes.test.ts` (plain box form and hash unchanged, what counts as colour, v4 and v3
accepted on a plain level and refused on an orange one).

`scripts/recheck-runs.ts` (run with `npx vite-node`, public URL and key in `SUPABASE_URL` / `SUPABASE_ANON_KEY`)
replays every live run on a level that uses colour as version 5 and keeps it only if it finishes in exactly its
leaderboard ticks; `--sql <file>` writes the migration. It went red as it should with gravity nudged to 97 (5 of
10 dropped). Migration `supabase/migrations/20261129000000_recheck_colour_runs.sql`: on levels with blue or
orange (tiles, sides, dispensers, cubes) the re-checked runs move to `sim` 5 and every other older run is deleted,
so a run sent after the check never lingers unplayable. Server: `tests/server/api.test.ts` runs the committed
migration with `psql` (its keep list swapped for one seeded run) over plain, white-dispenser, orange block,
blue block, orange side, orange dispenser and cube levels; checked red with orange left out of the tile test.
E2E: `tests/e2e/global.spec.ts` (a leaderboard run turned into version 4 still watches to the same time on a
plain level); checked red with version 4 removed from `OLDER_PHYSICS`.


## US-057 Disintegrator block
`src/sim/level.ts`: new `field` object (`cx`, `cy`), canonical form and `parseLevel` checks. `src/sim/sim.ts`:
`fields` (for drawing) and `fieldAt` (cell keys); never solid, so collisions and portal shots ignore them.
Each tick after the player moves, `inField(player)` runs `closePortals()` (both portals go, anything left in a
wall where a mouth was is freed with `unstickAll`); after the boxes move, `disintegrate()` takes every box
touching a field out of `boxes` (held ones too, clearing `player.holding`); a drop touching one is killed after
it moves. `stateHash` now includes the box count and ids. `src/app/render.ts`: `drawField` (violet
`FIELD_COLOUR`, see-through with rising streaks, animated in play), in `drawLevelObject`, `objectBounds` and the
play scene. `src/app/editor.ts`: Disintegrator tool (key F), click or drag to lay a line (`placeField`, a
`field` stroke); doors and fields share `isCellObject` for placing, moving and replacing walls.
`src/app/style.css`: `.icon-field`.

Unit: `tests/unit/fields.test.ts` (walk through; dropped, sliding plain/blue/orange, carried and
through-a-portal cubes destroyed, each with a control; portals close only on reaching the field; shot passes
to the wall behind; liquid vanishes and leaves the floor unpainted, with a control). Each rule was switched off in
turn and the matching tests went red. E2E: `tests/e2e/fields.spec.ts` (drag a line in the editor, carry a box
through to the finish, box gone; violet pixels in the editor, in play and in the thumbnail; shot through the
field, both portals close as the player reaches it); red with the sim rules off and with the field not drawn.

## US-058 Cube spawner
`src/sim/level.ts`: new `spawner` object (`x`, `y` = centre of the 2×2 frame, optional `paint`). `src/sim/sim.ts`:
`spawners` (`SpawnerState`, with its current `cube`); `spawnCube` makes a box with the spawner's id and paint
centred on the frame unless the player or a box overlaps that spot; first cubes are made once the player exists,
and every tick a spawner with no cube tries again. `src/app/render.ts`: `drawSpawner` (dashed 2×2 frame,
corners in the cube's frame colour, outline where the cube appears). `src/app/editor.ts`: Spawner tool (key C)
snapping its middle to the nearest grid corner, with its own pop-out (`spawner-flyout`, `fly-spawner-0/1/2`)
sharing the Box choices, remembered under `2dholes.spawner`; titles say Box / Blue cube / Orange cube spawner.

Unit: first cube in the middle in its colour and falling; remade many times over a disintegrator, never two at
once; never remade while it exists; waits while the player stands in the middle; a carried one destroyed comes
back at the spawner. Red with respawning off and with the player check off. E2E: pop-out, saved paint and
position, choice kept over a reload separately from Box, orange cubes made again and again over a floor
disintegrator (each cube object tagged in the page so a bounce cannot count; red with disintegration off).

## US-059 Leaderboards and the server
`levelUsesFields` in `src/sim/level.ts`; `physicsMatch` in `src/sim/replay.ts` refuses every older physics
version on a level with fields or spawners (`levelUsesColour` also counts a coloured spawner). Physics version
stays 5: no existing level holds either piece, so no run changes. The Edge Function bundles the same sim, so it
replays them. Unit: parse round trip keeps the hash, bad field and spawner rejected, a recorded run replays to
the same finish, version 4 refused on field and spawner levels and still allowed on a plain one. E2E:
`tests/e2e/global.spec.ts` builds a level with a disintegrator column, submits and approves it, finishes it
for rank 1 through the real server, then sends the same run straight to the function as version 4 (400, physics
message) and as version 5 (200); red with the `physicsMatch` check removed.

## US-060 Bounce off orange cubes
`src/sim/sim.ts` `moveAxis`: when the player (and only the player) is stopped by a cube, `hitPaint` is that
cube's paint instead of 0, so the existing orange-face rules in `moveBody` bounce the player off an orange cube
on every side, with the same `BOUNCE_MIN`. A carried cube is never an obstacle for the player, so it has no
effect. Cubes against cubes still see paint 0. Unit: `tests/unit/cube-player.test.ts` (drop onto plain, blue,
orange cubes; speed kept on the bounce; side bounce with plain and blue controls; underside bounce with a plain
control; spawner cube; carrying an orange cube into a wall; orange cube dropped on an orange cube). Red with the
cube paint ignored for the player, with it applied to cubes too, and with the carried cube made an obstacle.
E2E: `tests/e2e/cube-player.spec.ts` (an orange cube placed from the Box pop-out throws a player running right
back the other way); red with the cube paint ignored.

## US-061 Slide on blue cubes
Same change: landing on a blue cube sets `groundPaint` to blue, so `stepPlayer` uses blue grip and the build-up
to the speed cap. Unit: slippery on a blue cube against a plain box control, speed built past running speed
along a row of blue cubes, stopped by a blue cube's side, normal grip while carrying one. E2E: the player drops
onto a blue cube, stands on blue, and is still sliding six ticks after letting go; red with the cube paint
ignored.

## US-062 Leaderboards and replays
`SIM_VERSION` 6. `OLDER_PHYSICS` gains `cubes` (blue or orange cube or spawner, `levelUsesColourCubes` in
`src/sim/level.ts`) and `fields` (moved out of the blanket check in `physicsMatch`, `src/sim/replay.ts`, so
version 5 still counts on disintegrator levels). Version 5 differs only on coloured cubes; 3 and 4 keep every
earlier refusal. No migration: a count of the live tables on 02 Dec 2026 found no global level with a coloured
cube or spawner. Old version tests in `tests/unit/blue.test.ts` and `tests/unit/cubes.test.ts` now name version
4 explicitly instead of `SIM_VERSION - 1`. Unit: what version 5 is accepted and refused on; a run that bounces
off an orange cube replays to the same finish. E2E: `tests/e2e/global.spec.ts` approves a level with an orange
cube, runs it for rank 1 through the real server (stored as version 6), then sends it to the function as
version 5 (400) and 6 (200); red when version 5 is accepted on cube levels.
