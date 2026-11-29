import { describe, it, expect } from 'vitest';
import { ascii, run, idle, live } from './helpers';
import {
  Sim, IN_FIRE_A, IN_LEFT, IN_RIGHT, IN_USE, MAX_SPEED, RUN_SPEED, SIM_VERSION, makePortal, isDiagonal, type Box,
} from '../../src/sim/sim';
import { SUB, T, cellKey } from '../../src/sim/fixed';
import {
  BLUE, ORANGE, WHITE, WHITE_WALL, DARK_WALL, BLUE_BLOCK, ORANGE_BLOCK, canonicalLevel, levelHash, levelUsesColour,
  parseLevel, type LevelData, type TileKind,
} from '../../src/sim/level';
import { Recorder, parseReplay, runReplay } from '../../src/sim/replay';

/** A dark room whose left wall (cells x = 0, rows 1..4) is the given colour. Start on the right. */
function leftWall(colour: TileKind): LevelData {
  const l = ascii([
    'DDDDDDDDDDDDDD',
    'D............D',
    'D............D',
    'D............D',
    'D..........S.D',
    'DDDDDDDDDDDDDD',
  ]);
  l.tiles = l.tiles.map((t) => (t[0] === 0 && t[1] >= 1 && t[1] <= 4 ? [0, t[1], colour] : t));
  return l;
}

const fireLeft = { bits: IN_FIRE_A, ax: -100, ay: 0 };
const left = { bits: IN_LEFT, ax: -100, ay: 0 };

describe('US-052 portals on blue and orange', () => {
  for (const [name, colour] of [['blue', BLUE_BLOCK], ['orange', ORANGE_BLOCK], ['white', WHITE_WALL]] as const) {
    it(`US-052: a portal goes on ${name === 'orange' ? 'an' : 'a'} ${name} wall`, () => {
      const sim = live(leftWall(colour));
      run(sim, 10);
      sim.step(fireLeft);
      expect(sim.portals[0]).toMatchObject({ cx: 0, n: 0 });
    });
  }

  it('US-052: bare dark grey still takes no portal', () => {
    const sim = live(leftWall(DARK_WALL));
    run(sim, 10);
    sim.step(fireLeft);
    expect(sim.portals[0]).toBeNull();
  });

  it('US-052: a blue or orange side takes a portal; the dark sides of the same block do not', () => {
    const l = leftWall(DARK_WALL);
    // right side (direction 0) of the left wall coloured orange on rows 2 and 3 only
    l.tiles = l.tiles.map((t) => (t[0] === 0 && (t[1] === 2 || t[1] === 3) ? [0, t[1], DARK_WALL, 0, [ORANGE_BLOCK, 0, 0, 0]] : t));
    const sim = live(l);
    run(sim, 10);
    sim.step({ bits: IN_FIRE_A, ax: -100, ay: -14 }); // a little upwards, onto rows 2-3
    expect(sim.portals[0]).toMatchObject({ cx: 0, cy: 2, n: 0 });
  });

  for (const liquid of [BLUE, ORANGE, WHITE] as const) {
    it(`US-052: a dark wall painted by liquid (${liquid === BLUE ? 'blue' : liquid === ORANGE ? 'orange' : 'white'}) takes a portal`, () => {
      const l = leftWall(DARK_WALL);
      // pour sideways at the dark left wall until its face is painted
      for (const [id, row] of [[98, 2], [99, 3]]) {
        l.objects.push({ id, kind: 'dispenser', x: 3 * 32, y: row * 32 + 16, liquid, channel: 0, defaultOn: true, dir: 2, cap: 100 });
      }
      const sim = live(l);
      expect(paintedLeftWall(sim)).toBe(0);
      run(sim, 400);
      expect(paintedLeftWall(sim)).toBeGreaterThanOrEqual(2);
      sim.step(fireLeft);
      expect(sim.portals[0]?.n).toBe(0);
      expect(sim.portals[0]?.cx).toBe(0);
    });
  }

  for (const [name, colour] of [['blue', BLUE_BLOCK], ['orange', ORANGE_BLOCK]] as const) {
    it(`US-052: ${name === 'orange' ? 'an' : 'a'} ${name} sloped face takes a diagonal portal`, () => {
      const l = ascii([
        'WWWWWWWWWWWWWWWWWWWW',
        'W..................W',
        'W..................W',
        'W..................W',
        'W...........DDDDDDDW',
        'W...........DDDDDDDW',
        'W.S.......DDDDDDDDDW',
        'WWWWWWWWWWWWWWWWWWWW',
      ]);
      l.tiles.push([9, 6, colour, 1], [10, 5, colour, 1], [11, 4, colour, 1]);
      const sim = live(l);
      run(sim, 20);
      sim.step({ bits: IN_FIRE_A, ax: 230, ay: -1 });
      expect(sim.portals[0] && isDiagonal(sim.portals[0])).toBe(true);
    });
  }

  it('US-052: walking into a portal on an orange wall goes through it rather than bouncing', () => {
    const sim = live(leftWall(ORANGE_BLOCK));
    run(sim, 10);
    sim.step(fireLeft);
    expect(sim.portals[0]).toMatchObject({ cx: 0, n: 0 });
    sim.portals[1] = makePortal(13, 3, 2); // the right wall is dark, so the exit is placed by hand
    for (let i = 0; i < 300 && sim.player.teleports === 0; i++) sim.step(left);
    expect(sim.player.teleports).toBe(1);
  });

  it('US-052: a blue floor with a portal in it is still slippery around the portal', () => {
    const level = ascii([
      'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
      'D............................D',
      'D............................D',
      'D.S..........................D',
      'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
    ]);
    level.tiles = level.tiles.map((t) => (t[1] === 4 ? [t[0], 4, BLUE_BLOCK] : t));
    const sim = live(level);
    sim.step({ bits: IN_FIRE_A, ax: 100, ay: 100 });
    expect(sim.portals[0]?.n).toBe(3); // a floor portal, in the blue
    const right = { bits: IN_RIGHT, ax: 100, ay: 0 };
    let fastest = 0;
    for (let i = 0; i < 90 && sim.player.teleports === 0; i++) {
      sim.step(right);
      fastest = Math.max(fastest, sim.player.vx);
    }
    expect(fastest).toBeGreaterThan(RUN_SPEED); // blue keeps building speed past running speed
  });

  it('US-052: orange beside a portal still bounces a box', () => {
    const level = leftWall(ORANGE_BLOCK);
    level.objects.push({ id: 90, kind: 'box', x: 4 * 32, y: 5 * 32 });
    const sim = live(level);
    sim.portals[0] = makePortal(0, 1, 0); // rows 1-2 of the orange wall; the box slides into row 4
    sim.portals[1] = makePortal(13, 1, 2);
    run(sim, 10);
    const b = cube(sim);
    b.vx = -12 * SUB;
    let bounced = false;
    for (let i = 0; i < 60 && !bounced; i++) {
      sim.step(idle);
      bounced = b.vx > 0;
    }
    expect(bounced).toBe(true);
    expect(b.teleports).toBe(0);
  });
});

/** Counts the painted faces on the right side of the left wall. */
function paintedLeftWall(sim: Sim): number {
  let n = 0;
  for (let cy = 1; cy <= 4; cy++) if (sim.paint.has(cellKey(0, cy) * 4 + 0)) n++;
  return n;
}

/** A dark room, 30 cells wide, with a box or cube resting on the floor at cell 3. */
function floorRoom(paint?: typeof BLUE | typeof ORANGE): LevelData {
  const level = ascii([
    'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
    'D............................D',
    'D............................D',
    'D............................D',
    'D............................D',
    'D............................D',
    'D..........................S.D',
    'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
  ]);
  level.objects.push({ id: 90, kind: 'box', x: 3 * 32 + 16, y: 7 * 32, ...(paint ? { paint } : {}) });
  return level;
}

function cube(sim: Sim): Box {
  return sim.boxes.find((b) => b.id === 90)!;
}

describe('US-053 blue cube', () => {
  it('US-053: on a dark floor a blue cube keeps sliding; a plain box stops', () => {
    for (const paint of [BLUE, undefined] as const) {
      const sim = live(floorRoom(paint));
      run(sim, 10);
      const b = cube(sim);
      b.vx = 4 * SUB;
      run(sim, 60);
      if (paint) expect(b.vx).toBe(4 * SUB);
      else expect(b.vx).toBe(0);
    }
  });

  it('US-053: it stops dead against a wall', () => {
    const sim = live(floorRoom(BLUE));
    run(sim, 10);
    const b = cube(sim);
    b.vx = -6 * SUB;
    run(sim, 60);
    expect(b.vx).toBe(0);
    expect(b.x - b.hw).toBe(1 * T);
  });

  it('US-053: an orange wall bounces it, and it keeps that speed', () => {
    const level = floorRoom(BLUE);
    level.tiles = level.tiles.map((t) => (t[0] === 0 ? [0, t[1], ORANGE_BLOCK] : t));
    const sim = live(level);
    run(sim, 10);
    const b = cube(sim);
    b.vx = -6 * SUB;
    run(sim, 60);
    expect(b.vx).toBe(6 * SUB);
  });

  it('US-053: it slides down a slope, speeding up, and never passes the speed cap', () => {
    const rows = [
      'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
      'D............................D',
      'D............................D',
      'D............................D',
      'D............................D',
      'D............................D',
      'D..........................S.D',
      'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
    ];
    const level = ascii(rows);
    // a long dark ramp falling to the right from (1,2) to (5,6), clear of the ceiling
    for (let i = 0; i < 5; i++) {
      level.tiles.push([1 + i, 2 + i, DARK_WALL, 2]);
      for (let y = 3 + i; y <= 6; y++) level.tiles.push([1 + i, y, DARK_WALL]);
    }
    level.objects.push({ id: 90, kind: 'box', x: 1 * 32 + 16, y: 2 * 32, paint: BLUE });
    const sim = live(level);
    let maxV = 0;
    let fastest = 0;
    for (let i = 0; i < 200; i++) {
      sim.step(idle);
      const b = cube(sim);
      maxV = Math.max(maxV, Math.abs(b.vx), Math.abs(b.vy));
      fastest = Math.max(fastest, b.vx);
    }
    expect(fastest).toBeGreaterThan(4 * SUB);
    expect(maxV).toBeLessThanOrEqual(MAX_SPEED);
  });

  it('US-053: it can be picked up and carried like a box', () => {
    const level = floorRoom(BLUE);
    const sim = live(level);
    const b = cube(sim);
    sim.player.x = b.x + 30 * SUB;
    sim.player.y = 7 * T - sim.player.hh;
    run(sim, 5);
    sim.step({ bits: IN_USE, ax: -100, ay: 0 });
    expect(b.held).toBe(true);
  });
});

describe('US-054 orange cube', () => {
  it('US-054: dropped onto a dark floor it keeps bouncing back up; a plain box stays down', () => {
    for (const paint of [ORANGE, undefined] as const) {
      const level = floorRoom(paint);
      const box = level.objects.find((o) => o.id === 90)!;
      (box as { y: number }).y = 3 * 32; // three cells up
      const sim = live(level);
      let lowest = Infinity;
      let highAfterBounce = Infinity;
      let bounced = false;
      for (let i = 0; i < 400; i++) {
        sim.step(idle);
        const b = cube(sim);
        lowest = Math.min(lowest, 7 * T - (b.y + b.hh));
        if (b.vy < 0) bounced = true;
        if (bounced && i > 200) highAfterBounce = Math.min(highAfterBounce, b.y);
      }
      if (paint) {
        expect(bounced).toBe(true);
        // still getting high off the floor well after the first bounce
        expect(highAfterBounce).toBeLessThan(5 * T);
      } else {
        expect(bounced).toBe(false);
      }
    }
  });

  it('US-054: it bounces off a dark wall with no speed lost', () => {
    const sim = live(floorRoom(ORANGE));
    const b = cube(sim);
    // thrown left through the air from a cell above the floor
    b.y = 4 * T;
    b.vx = -8 * SUB;
    b.vy = 0;
    let after = 0;
    for (let i = 0; i < 20 && after <= 0; i++) {
      sim.step(idle);
      after = b.vx;
    }
    expect(after).toBe(8 * SUB);
  });

  it('US-054: it bounces off a closed door', () => {
    const level = floorRoom(ORANGE);
    level.objects.push({ id: 91, kind: 'door', cx: 6, cy: 6, channel: 3 });
    const sim = live(level);
    run(sim, 10);
    const b = cube(sim);
    b.vx = 12 * SUB;
    let reversed = false;
    for (let i = 0; i < 60 && !reversed; i++) {
      sim.step(idle);
      reversed = b.vx < 0;
    }
    expect(reversed).toBe(true);
  });

  it('US-054: it bounces off a dark sloped face at 45 degrees', () => {
    const level = floorRoom(ORANGE);
    level.tiles.push([8, 6, DARK_WALL, 1]); // floor slope rising right
    const sim = live(level);
    run(sim, 10);
    const b = cube(sim);
    b.vx = 12 * SUB;
    let up = false;
    for (let i = 0; i < 60 && !up; i++) {
      sim.step(idle);
      up = b.vy < -3 * SUB;
    }
    expect(up).toBe(true);
  });

  it('US-054: it does not bounce off another cube', () => {
    const level = floorRoom(ORANGE);
    level.objects.push({ id: 92, kind: 'box', x: 8 * 32 + 16, y: 7 * 32 });
    const sim = live(level);
    run(sim, 10);
    const b = cube(sim);
    b.vx = 6 * SUB;
    let touched = false;
    for (let i = 0; i < 60; i++) {
      sim.step(idle);
      if (b.vx === 0) touched = true;
      expect(b.vx).toBeGreaterThanOrEqual(0);
    }
    expect(touched).toBe(true);
  });

  it('US-054: while held it does not bounce off walls', () => {
    const level = floorRoom(ORANGE);
    const sim = live(level);
    const b = cube(sim);
    sim.player.x = b.x + 30 * SUB;
    sim.player.y = 7 * T - sim.player.hh;
    run(sim, 5);
    sim.step({ bits: IN_USE, ax: -100, ay: 0 });
    expect(b.held).toBe(true);
    // walk left into the wall holding it; it stays held and never flies away
    for (let i = 0; i < 120; i++) {
      sim.step(left);
      expect(b.vx).toBeLessThanOrEqual(MAX_SPEED);
    }
    expect(b.held).toBe(true);
  });
});

describe('US-056 levels, versions and old runs', () => {
  it('US-056: a plain box keeps its old form (and hash); cubes carry their paint', () => {
    const plain = { v: 1 as const, tiles: [], objects: [{ id: 1, kind: 'box' as const, x: 10, y: 20 }] };
    expect(canonicalLevel(plain).objects[0]).toEqual({ id: 1, kind: 'box', x: 10, y: 20 });
    expect(levelHash(plain)).toBe(levelHash(JSON.parse(JSON.stringify(plain))));
    const blue = { ...plain, objects: [{ ...plain.objects[0], paint: BLUE as typeof BLUE }] };
    expect(canonicalLevel(blue).objects[0]).toEqual({ id: 1, kind: 'box', x: 10, y: 20, paint: BLUE });
    expect(levelHash(blue)).not.toBe(levelHash(plain));
    expect(parseLevel(blue)).toEqual(canonicalLevel(blue));
    expect(() => parseLevel({ ...plain, objects: [{ ...plain.objects[0], paint: WHITE }] })).toThrow(/Bad box/);
  });

  it('US-056: what counts as blue or orange: blocks, sides, dispensers and cubes of either', () => {
    const base = ascii(['WWWW', 'W.SW', 'WWWW']);
    expect(levelUsesColour(base)).toBe(false);
    expect(levelUsesColour({ ...base, tiles: [...base.tiles, [9, 9, ORANGE_BLOCK]] })).toBe(true);
    expect(levelUsesColour({ ...base, tiles: [...base.tiles, [9, 9, DARK_WALL, 0, [0, 0, ORANGE_BLOCK, 0]]] })).toBe(true);
    expect(levelUsesColour({ ...base, tiles: [...base.tiles, [9, 9, BLUE_BLOCK, 2]] })).toBe(true);
    const pour = (liquid: number) => ({ ...base, objects: [...base.objects, { id: 9, kind: 'dispenser' as const, x: 50, y: 40, liquid, channel: 0, defaultOn: true, dir: 1, cap: 10 }] }) as LevelData;
    expect(levelUsesColour(pour(ORANGE))).toBe(true);
    expect(levelUsesColour(pour(BLUE))).toBe(true);
    expect(levelUsesColour(pour(WHITE))).toBe(false);
    expect(levelUsesColour({ ...base, objects: [...base.objects, { id: 9, kind: 'box', x: 50, y: 64 }] })).toBe(false);
    expect(levelUsesColour({ ...base, objects: [...base.objects, { id: 9, kind: 'box', x: 50, y: 64, paint: ORANGE }] })).toBe(true);
  });

  it('US-056: physics 4 runs still play on levels with no blue or orange, and are refused where there is', () => {
    expect(SIM_VERSION).toBe(5);
    const record = (level: LevelData) => {
      const sim = new Sim(level);
      const rec = new Recorder();
      const right = { bits: IN_RIGHT, ax: 100, ay: 0 };
      for (let i = 0; i < 400 && !sim.finished; i++) {
        rec.push(right);
        sim.step(right);
      }
      return rec.finish(levelHash(level));
    };
    const plain = ascii(['WWWWWWWWWW', 'W........W', 'W.S....F.W', 'WWWWWWWWWW']);
    const v4 = { ...record(plain), sim: 4 };
    expect(parseReplay(v4, plain).sim).toBe(4);
    expect(runReplay(plain, v4).finished).toBe(true);
    const v3 = { ...v4, sim: 3 };
    expect(parseReplay(v3, plain).sim).toBe(3);

    const orange = ascii(['WWWWWWWWWW', 'W........W', 'W.S....F.W', 'WWWWWWWWWW']);
    orange.tiles.push([4, 0, ORANGE_BLOCK]);
    const o4 = { ...record(orange), sim: 4 };
    expect(() => parseReplay(o4, orange)).toThrow(/different version of the game physics/);
    expect(() => parseReplay({ ...o4, sim: 3 }, orange)).toThrow(/different version of the game physics/);
    expect(parseReplay({ ...o4, sim: 5 }, orange).sim).toBe(5);
    expect(() => parseReplay({ ...v4, sim: 2 }, plain)).toThrow(/different version/);
  });
});
