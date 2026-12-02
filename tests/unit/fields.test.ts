import { describe, it, expect } from 'vitest';
import { ascii, run, idle, live } from './helpers';
import { Sim, IN_FIRE_A, IN_FIRE_B, IN_RIGHT, IN_USE, SIM_VERSION, makePortal, type Box } from '../../src/sim/sim';
import { SUB, T, cellKey } from '../../src/sim/fixed';
import { BLUE, ORANGE, canonicalLevel, levelHash, parseLevel, type LevelData, type LevelObject } from '../../src/sim/level';
import { Recorder, physicsMatch, runReplay } from '../../src/sim/replay';

const TILE = 32;
/** A disintegrator column at cell x = 6, from the floor to the ceiling (rows 1 to 4). */
const column = (cx = 6): LevelObject[] => [1, 2, 3, 4].map((cy) => ({ id: 0, kind: 'field', cx, cy }));

/** A white room 16 wide; the start is at cell 1 on the floor (row 4). */
function room(extra: LevelObject[] = [], rows?: string[]): LevelData {
  return ascii(rows ?? [
    'WWWWWWWWWWWWWWWW',
    'W..............W',
    'W..............W',
    'W..............W',
    'WS.............W',
    'WWWWWWWWWWWWWWWW',
  ], extra);
}

const right = { bits: IN_RIGHT, ax: 100, ay: 0 };
const cellX = (sim: Sim) => Math.floor(sim.player.x / SUB / TILE);

describe('US-057 disintegrator', () => {
  it('US-057: the player walks straight through a disintegrator column', () => {
    const sim = live(room(column()));
    run(sim, 150, right);
    expect(cellX(sim)).toBeGreaterThan(8);
  });

  it('US-057: a box dropped onto one is destroyed and stays gone', () => {
    const sim = live(room([{ id: 0, kind: 'box', x: 6 * TILE + 16, y: 2 * TILE }, { id: 0, kind: 'field', cx: 6, cy: 4 }]));
    expect(sim.boxes).toHaveLength(1);
    run(sim, 60);
    expect(sim.boxes).toHaveLength(0);
    run(sim, 300);
    expect(sim.boxes).toHaveLength(0);
  });

  it('US-057: the same box with no disintegrator lands and stays (control)', () => {
    const sim = live(room([{ id: 0, kind: 'box', x: 6 * TILE + 16, y: 2 * TILE }]));
    run(sim, 360);
    expect(sim.boxes).toHaveLength(1);
  });

  for (const [name, paint] of [['plain box', 0], ['blue cube', BLUE], ['orange cube', ORANGE]] as const) {
    it(`US-057: ${name === 'orange cube' ? 'an' : 'a'} ${name} sliding along the floor into one is destroyed`, () => {
      const box: LevelObject = paint ? { id: 0, kind: 'box', x: 3 * TILE + 16, y: 5 * TILE, paint } : { id: 0, kind: 'box', x: 3 * TILE + 16, y: 5 * TILE };
      const sim = live(room([box, ...column(5)]));
      run(sim, 5);
      sim.boxes[0].vx = 10 * SUB;
      let destroyedAt = -1;
      for (let i = 0; i < 200 && destroyedAt < 0; i++) {
        sim.step(idle);
        if (!sim.boxes.length) destroyedAt = i;
      }
      expect(destroyedAt).toBeGreaterThanOrEqual(0);
    });
  }

  it('US-057: a cube carried into one is destroyed; the player keeps going with empty hands', () => {
    const sim = live(room(column(), [
      'WWWWWWWWWWWWWWWW',
      'W..............W',
      'W..............W',
      'W..............W',
      'WSB............W',
      'WWWWWWWWWWWWWWWW',
    ]));
    run(sim, 5);
    sim.step({ bits: IN_USE, ax: 100, ay: 0 });
    expect(sim.player.holding).not.toBeNull();
    run(sim, 150, right);
    expect(sim.boxes).toHaveLength(0);
    expect(sim.player.holding).toBeNull();
    expect(cellX(sim)).toBeGreaterThan(8);
  });

  it('US-057: a cube coming out of a portal into one is destroyed', () => {
    for (const withField of [false, true]) {
      // the box drops into a floor portal and comes out of the left wall, straight into the field
      const extra: LevelObject[] = [{ id: 0, kind: 'box', x: 9 * TILE, y: 2 * TILE }];
      if (withField) extra.push({ id: 0, kind: 'field', cx: 2, cy: 3 }, { id: 0, kind: 'field', cx: 2, cy: 4 });
      const l = room(extra, [
        'WWWWWWWWWWWWWWWW',
        'W..............W',
        'W..............W',
        'W..............W',
        'W.............SW',
        'WWWWWWWWWWWWWWWW',
      ]);
      const sim = live(l);
      sim.portals = [makePortal(8, 5, 3), makePortal(0, 3, 0)];
      let came = false;
      for (let i = 0; i < 200; i++) {
        sim.step(idle);
        if (sim.boxes[0]?.teleports) came = true;
      }
      if (withField) expect(sim.boxes).toHaveLength(0);
      else {
        expect(came).toBe(true);
        expect(sim.boxes).toHaveLength(1);
      }
    }
  });

  it('US-057: walking into one closes both portals', () => {
    const sim = live(room(column()));
    run(sim, 5);
    sim.step({ bits: IN_FIRE_A, ax: -100, ay: -20 });
    sim.step(idle);
    sim.step({ bits: IN_FIRE_B, ax: 20, ay: -100 });
    expect(sim.portals[0]).not.toBeNull();
    expect(sim.portals[1]).not.toBeNull();
    let closedAt = -1;
    for (let i = 0; i < 150 && closedAt < 0; i++) {
      sim.step(right);
      if (!sim.portals[0] && !sim.portals[1]) closedAt = i;
    }
    expect(closedAt).toBeGreaterThanOrEqual(0);
    // they closed as the player reached the field, not before
    expect(sim.player.x + sim.player.hw).toBeGreaterThan(6 * T);
    expect(sim.player.x - sim.player.hw).toBeLessThan(7 * T);
  });

  it('US-057: a portal shot passes through it to the wall behind', () => {
    const sim = live(room(column()));
    run(sim, 5);
    sim.step({ bits: IN_FIRE_A, ax: 100, ay: 0 });
    expect(sim.portals[0]).toMatchObject({ cx: 15, n: 2 });
  });

  it('US-057: liquid poured onto one vanishes and paints nothing below it', () => {
    for (const withField of [false, true]) {
      const extra: LevelObject[] = [{ id: 0, kind: 'dispenser', x: 6 * TILE + 16, y: TILE + 16, liquid: BLUE, channel: 0, defaultOn: true, dir: 1, cap: 100 }];
      if (withField) extra.push({ id: 0, kind: 'field', cx: 6, cy: 3 });
      const sim = live(room(extra));
      run(sim, 300);
      const floor = sim.paint.get(cellKey(6, 5) * 4 + 3);
      if (withField) {
        expect(floor).toBeUndefined();
        expect(sim.aliveParticles()).toBeLessThan(10);
      } else expect(floor).toBe(BLUE);
    }
  });
});

describe('US-058 cube spawner', () => {
  const spawner = (x: number, y: number, paint?: typeof BLUE | typeof ORANGE): LevelObject =>
    (paint ? { id: 0, kind: 'spawner', x, y, paint } : { id: 0, kind: 'spawner', x, y });

  it('US-058: its cube starts in the middle of the frame, in its colour, and falls out', () => {
    const sim = live(room([spawner(8 * TILE, 2 * TILE, ORANGE)]));
    expect(sim.boxes).toHaveLength(1);
    const b = sim.boxes[0];
    expect([b.x, b.y, b.paint]).toEqual([8 * TILE * SUB, 2 * TILE * SUB, ORANGE]);
    run(sim, 20);
    expect(sim.boxes[0].y).toBeGreaterThan(2 * TILE * SUB);
  });

  it('US-058: a destroyed cube is made again, one at a time', () => {
    // the cube falls onto a disintegrator in the floor row, over and over
    const sim = live(room([spawner(7 * TILE, 2 * TILE, BLUE), { id: 0, kind: 'field', cx: 6, cy: 4 }, { id: 0, kind: 'field', cx: 7, cy: 4 }]));
    const seen = new Set<Box>();
    for (let i = 0; i < 300; i++) {
      sim.step(idle);
      expect(sim.boxes.length).toBeLessThanOrEqual(1);
      for (const b of sim.boxes) seen.add(b);
    }
    expect(seen.size).toBeGreaterThan(3);
    for (const b of seen) expect(b.paint).toBe(BLUE);
  });

  it('US-058: a cube that is not destroyed is never made again', () => {
    const sim = live(room([spawner(7 * TILE, 2 * TILE)]));
    const first = sim.boxes[0];
    run(sim, 300);
    expect(sim.boxes).toEqual([first]);
  });

  it('US-058: with the player in the middle the cube waits until it is clear', () => {
    // the spawner sits right on the start
    const sim = live(room([spawner(TILE + 16, 4 * TILE + 8)]));
    expect(sim.boxes).toHaveLength(0);
    run(sim, 5);
    expect(sim.boxes).toHaveLength(0);
    run(sim, 40, right);
    expect(sim.boxes).toHaveLength(1);
    expect(sim.boxes[0].x).toBe((TILE + 16) * SUB);
  });

  it('US-058: a carried spawner cube destroyed in a field drops from the hands and comes back at the spawner', () => {
    const sim = live(room([spawner(3 * TILE, 4 * TILE), ...column()]));
    run(sim, 30);
    sim.step({ bits: IN_USE, ax: 100, ay: 0 });
    const held = sim.player.holding;
    expect(held).not.toBeNull();
    run(sim, 150, right);
    expect(sim.player.holding).toBeNull();
    expect(sim.boxes).toHaveLength(1);
    expect(sim.boxes[0]).not.toBe(held);
    expect(Math.abs(sim.boxes[0].x - 3 * TILE * SUB)).toBeLessThan(TILE * SUB);
  });
});

describe('US-059 level format, replays and older physics', () => {
  const level = () => room([{ id: 0, kind: 'spawner', x: 8 * TILE, y: 2 * TILE, paint: BLUE }, ...column()]);

  it('US-059: disintegrators and spawners survive parsing with the same hash', () => {
    const l = level();
    const parsed = parseLevel(JSON.parse(JSON.stringify(l)));
    expect(levelHash(parsed)).toBe(levelHash(l));
    expect(canonicalLevel(l).objects.filter((o) => o.kind === 'field')).toHaveLength(4);
    expect(() => parseLevel({ ...l, objects: [...l.objects, { id: 999, kind: 'field', cx: 1.5, cy: 0 }] })).toThrow();
    expect(() => parseLevel({ ...l, objects: [...l.objects, { id: 999, kind: 'spawner', x: 0, y: 0, paint: 7 }] })).toThrow();
  });

  it('US-059: a recorded run on such a level replays to the same finish', () => {
    const l = room(column(), [
      'WWWWWWWWWWWWWWWW',
      'W..............W',
      'W..............W',
      'W..............W',
      'WS...........F.W',
      'WWWWWWWWWWWWWWWW',
    ]);
    const sim = new Sim(l);
    const rec = new Recorder();
    for (let i = 0; i < 400 && !sim.finished; i++) {
      rec.push(right);
      sim.step(right);
    }
    expect(sim.finished).toBe(true);
    const r = runReplay(l, rec.finish(levelHash(l)));
    expect(r).toMatchObject({ finished: true, ticks: sim.finishTick });
  });

  it('US-059: older physics is refused on a level with these pieces, still allowed on a plain one', () => {
    expect(physicsMatch(4, room())).toBe(true);
    expect(physicsMatch(4, room(column()))).toBe(false);
    expect(physicsMatch(4, room([{ id: 0, kind: 'spawner', x: 8 * TILE, y: 2 * TILE }]))).toBe(false);
    expect(physicsMatch(SIM_VERSION, level())).toBe(true);
  });
});
