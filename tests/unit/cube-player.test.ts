import { describe, it, expect } from 'vitest';
import { ascii, run, idle, live } from './helpers';
import { Sim, IN_RIGHT, IN_USE, IN_JUMP, SIM_VERSION, RUN_SPEED, type Box } from '../../src/sim/sim';
import { SUB } from '../../src/sim/fixed';
import { BLUE, ORANGE, ORANGE_BLOCK, levelHash, type LevelData, type LevelObject } from '../../src/sim/level';
import { Recorder, physicsMatch, runReplay } from '../../src/sim/replay';

const TILE = 32;
const FLOOR = 5 * TILE; // top of the floor row
type Paint = 0 | typeof BLUE | typeof ORANGE;
const cube = (x: number, y: number, paint: Paint): LevelObject =>
  (paint ? { id: 0, kind: 'box', x, y, paint } : { id: 0, kind: 'box', x, y });

/** A white room 16 wide with the floor's top at y = 160; the start is at cell 1. */
function room(extra: LevelObject[] = []): LevelData {
  return ascii([
    'WWWWWWWWWWWWWWWW',
    'W..............W',
    'W..............W',
    'W..............W',
    'WS.............W',
    'WWWWWWWWWWWWWWWW',
  ], extra);
}

const right = { bits: IN_RIGHT, ax: 100, ay: 0 };
const PAINTS: [string, Paint][] = [['plain box', 0], ['blue cube', BLUE], ['orange cube', ORANGE]];

/** Drops the player from high up onto a cube resting on the floor; counts the times it heads back up. */
function dropOnto(paint: Paint): { bounces: number; landedOn: number } {
  const sim = live(room([cube(8 * TILE, FLOOR, paint)]));
  run(sim, 30); // the cube settles
  const b = sim.boxes[0];
  sim.player.x = b.x;
  sim.player.y = 1 * TILE * SUB + sim.player.hh;
  sim.player.vx = 0;
  sim.player.vy = 0;
  let bounces = 0;
  let landedOn = -1;
  for (let i = 0; i < 90; i++) {
    const vy = sim.player.vy;
    sim.step(idle);
    if (vy > 0 && sim.player.vy < 0) bounces++;
    if (sim.player.ground && landedOn < 0) landedOn = sim.player.groundPaint;
  }
  return { bounces, landedOn };
}

/** Runs the player along the floor into the side of a cube, lets go, and reports the lowest vx seen. */
function runInto(paint: Paint, holding = false): { minVx: number; cubeX: number; x: number } {
  const sim = live(room([cube(8 * TILE, FLOOR, paint)]));
  run(sim, 5);
  let minVx = 0;
  for (let i = 0; i < 120; i++) {
    sim.step(i < 80 ? right : idle);
    minVx = Math.min(minVx, sim.player.vx);
  }
  return { minVx, cubeX: sim.boxes[0].x, x: sim.player.x };
}

describe('US-060 bounce off orange cubes', () => {
  for (const [name, paint] of PAINTS) {
    it(`US-060: landing on ${name === 'orange cube' ? 'an' : 'a'} ${name} ${paint === ORANGE ? 'bounces the player back up' : 'does not bounce (control)'}`, () => {
      const r = dropOnto(paint);
      if (paint === ORANGE) expect(r.bounces).toBeGreaterThanOrEqual(2);
      else expect(r.bounces).toBe(0);
    });
  }

  it('US-060: a bounce off an orange cube keeps the landing speed, the same as an orange floor', () => {
    const sim = live(room([cube(8 * TILE, FLOOR, ORANGE)]));
    run(sim, 30);
    sim.player.x = sim.boxes[0].x;
    sim.player.y = 1 * TILE * SUB + sim.player.hh;
    let down = 0;
    let up = 0;
    for (let i = 0; i < 60 && !up; i++) {
      const vy = sim.player.vy;
      sim.step(idle);
      if (vy > 0 && sim.player.vy < 0) {
        down = vy;
        up = sim.player.vy;
      }
    }
    // the speed is reversed whole, then gravity for the rest of the tick
    expect(up).toBeLessThan(0);
    expect(Math.abs(Math.abs(up) - down)).toBeLessThanOrEqual(2 * 96);
  });

  for (const [name, paint] of PAINTS) {
    it(`US-060: running into the side of ${name === 'orange cube' ? 'an' : 'a'} ${name} ${paint === ORANGE ? 'bounces the player back' : 'stops the player (control)'}`, () => {
      const r = runInto(paint);
      if (paint === ORANGE) expect(r.minVx).toBeLessThan(-RUN_SPEED / 2);
      else {
        expect(r.minVx).toBe(0);
        expect(r.x).toBeLessThan(r.cubeX);
      }
    });
  }

  for (const paint of [0, ORANGE] as Paint[]) {
    it(`US-060: jumping up into the underside of ${paint ? 'an orange cube bounces the player down' : 'a plain box stops the player (control)'}`, () => {
      const sim = live(room([cube(3 * TILE + 16, 2 * TILE, paint)]));
      run(sim, 5);
      // hold the cube in the air above the player's head (as if on a ledge)
      const b = sim.boxes[0];
      const hold = () => { b.y = 2 * TILE * SUB + 4 * SUB; b.vy = 0; b.vx = 0; };
      sim.player.x = b.x;
      hold();
      sim.step({ bits: IN_JUMP, ax: 1, ay: 0 });
      let fastDown = 0;
      for (let i = 0; i < 40; i++) {
        hold();
        const vy = sim.player.vy;
        sim.step({ bits: IN_JUMP, ax: 1, ay: 0 });
        if (vy < 0 && sim.player.vy > 0) fastDown = Math.max(fastDown, sim.player.vy);
      }
      if (paint === ORANGE) expect(fastDown).toBeGreaterThan(2 * SUB);
      else expect(fastDown).toBeLessThanOrEqual(2 * 96);
    });
  }

  it('US-060: an orange cube from a spawner bounces the player too', () => {
    const sim = live(room([{ id: 0, kind: 'spawner', x: 8 * TILE, y: 3 * TILE, paint: ORANGE }]));
    run(sim, 60);
    sim.player.x = sim.boxes[0].x;
    sim.player.y = 1 * TILE * SUB + sim.player.hh;
    let bounced = false;
    for (let i = 0; i < 60; i++) {
      const vy = sim.player.vy;
      sim.step(idle);
      if (vy > 0 && sim.player.vy < 0) bounced = true;
    }
    expect(bounced).toBe(true);
  });

  it('US-060: carrying an orange cube changes nothing: no bounce off a wall or the floor', () => {
    const sim = live(room([cube(2 * TILE + 16, FLOOR, ORANGE)]));
    run(sim, 5);
    sim.step({ bits: IN_USE, ax: 100, ay: 0 });
    expect(sim.player.holding?.paint).toBe(ORANGE);
    let minVx = 0;
    let rises = 0;
    for (let i = 0; i < 200; i++) {
      const vy = sim.player.vy;
      sim.step(i < 120 ? right : idle);
      minVx = Math.min(minVx, sim.player.vx);
      if (vy > 0 && sim.player.vy < 0) rises++;
    }
    expect(sim.player.holding).not.toBeNull();
    expect(minVx).toBe(0);
    expect(rises).toBe(0);
  });

  it('US-060: cubes against cubes are unchanged: an orange cube dropped on an orange cube does not bounce off it', () => {
    const sim = live(room([cube(8 * TILE, FLOOR, ORANGE), cube(8 * TILE, 1 * TILE + 24, ORANGE)]));
    const top = sim.boxes[1] as Box;
    let rises = 0;
    for (let i = 0; i < 120; i++) {
      const vy = top.vy;
      sim.step(idle);
      if (vy > 2 * SUB && top.vy < 0) rises++;
    }
    expect(rises).toBe(0);
    expect(top.y).toBeLessThan(sim.boxes[0].y);
  });
});

describe('US-061 slide on blue cubes', () => {
  /** The player standing on a cube, moving right at `vx`, then let go for one tick. */
  function slideOn(paint: Paint): { groundPaint: number; lost: number } {
    const sim = live(room([cube(8 * TILE, FLOOR, paint)]));
    run(sim, 30);
    sim.player.x = sim.boxes[0].x - 8 * SUB;
    sim.player.y = sim.boxes[0].y - sim.boxes[0].hh - sim.player.hh - SUB;
    run(sim, 10); // land on it
    sim.player.vx = 2 * SUB;
    const before = sim.player.vx;
    sim.step(idle);
    return { groundPaint: sim.player.groundPaint, lost: before - sim.player.vx };
  }

  for (const [name, paint] of PAINTS.filter(([, p]) => p !== ORANGE)) {
    it(`US-061: standing on a ${name} ${paint === BLUE ? 'is slippery, like a blue floor' : 'has normal grip (control)'}`, () => {
      const r = slideOn(paint);
      if (paint === BLUE) {
        expect(r.groundPaint).toBe(BLUE);
        expect(r.lost).toBeLessThanOrEqual(2);
      } else {
        expect(r.groundPaint).toBe(0);
        expect(r.lost).toBeGreaterThan(100);
      }
    });
  }

  it('US-061: holding a direction on a blue cube builds speed past running speed', () => {
    // a long row of blue cubes, side by side, to run along
    const row = Array.from({ length: 14 }, (_, k) => cube(3 * TILE + 12 + k * 24, FLOOR, BLUE));
    const sim = live(room(row));
    run(sim, 30);
    sim.player.x = sim.boxes[0].x;
    sim.player.y = sim.boxes[0].y - sim.boxes[0].hh - sim.player.hh - SUB;
    run(sim, 10);
    let top = 0;
    for (let i = 0; i < 120; i++) {
      sim.step(right);
      if (sim.player.ground && sim.player.groundPaint === BLUE) top = Math.max(top, sim.player.vx);
    }
    expect(top).toBeGreaterThan(RUN_SPEED);
  });

  it('US-061: running into the side of a blue cube stops the player, like a blue wall', () => {
    const r = runInto(BLUE);
    expect(r.minVx).toBe(0);
    expect(r.x).toBeLessThan(r.cubeX);
  });

  it('US-061: carrying a blue cube changes nothing: normal grip on the floor', () => {
    const sim = live(room([cube(2 * TILE + 16, FLOOR, BLUE)]));
    run(sim, 5);
    sim.step({ bits: IN_USE, ax: 100, ay: 0 });
    expect(sim.player.holding?.paint).toBe(BLUE);
    run(sim, 20, right);
    expect(sim.player.groundPaint).toBe(0);
    sim.step(idle);
    sim.step(idle);
    expect(sim.player.vx).toBeLessThan(RUN_SPEED - 2 * 150);
  });
});

describe('US-062 leaderboards and replays', () => {
  const orangeCube = () => room([cube(8 * TILE, FLOOR, ORANGE)]);

  it('US-062: physics 6; version 5 still counts unless there is a blue or orange cube or spawner', () => {
    expect(SIM_VERSION).toBe(6);
    const orangeTile = room();
    orangeTile.tiles.push([6, 3, ORANGE_BLOCK]);
    const fields: LevelObject[] = [{ id: 0, kind: 'field', cx: 6, cy: 4 }];
    expect(physicsMatch(5, room())).toBe(true);
    expect(physicsMatch(5, orangeTile)).toBe(true);
    expect(physicsMatch(5, room(fields))).toBe(true);
    expect(physicsMatch(5, room([cube(8 * TILE, FLOOR, 0)]))).toBe(true);
    expect(physicsMatch(5, orangeCube())).toBe(false);
    expect(physicsMatch(5, room([cube(8 * TILE, FLOOR, BLUE)]))).toBe(false);
    expect(physicsMatch(5, room([{ id: 0, kind: 'spawner', x: 8 * TILE, y: 2 * TILE, paint: BLUE }]))).toBe(false);
    expect(physicsMatch(5, room([{ id: 0, kind: 'spawner', x: 8 * TILE, y: 2 * TILE }]))).toBe(true);
    // older than 5 still refused where it was before
    expect(physicsMatch(4, room(fields))).toBe(false);
    expect(physicsMatch(4, orangeTile)).toBe(false);
    expect(physicsMatch(4, room())).toBe(true);
    expect(physicsMatch(6, orangeCube())).toBe(true);
  });

  it('US-062: a run that bounces off an orange cube replays to the same finish', () => {
    const l = ascii([
      'WWWWWWWWWWWWWWWW',
      'W..............W',
      'W..............W',
      'W..............W',
      'WS...........F.W',
      'WWWWWWWWWWWWWWWW',
    ], [cube(5 * TILE, FLOOR, ORANGE)]);
    const sim = new Sim(l);
    const rec = new Recorder();
    let bounced = false;
    for (let i = 0; i < 600 && !sim.finished; i++) {
      // jump over the cube, landing on it on the way
      const inp = { bits: IN_RIGHT | (i === 20 ? IN_JUMP : 0), ax: 100, ay: 0 };
      rec.push(inp);
      const vy = sim.player.vy;
      sim.step(inp);
      if (vy > 0 && sim.player.vy < 0) bounced = true;
    }
    expect(bounced).toBe(true);
    expect(sim.finished).toBe(true);
    expect(runReplay(l, rec.finish(levelHash(l)))).toMatchObject({ finished: true, ticks: sim.finishTick });
  });
});
