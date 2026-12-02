import { test, expect, type Page } from '@playwright/test';
import { freshApp, newLevel, buildRoom, placeStartFinish, startPlaying, clickCell } from './helpers';

/** A white room with one cube of the chosen pop-out paint (1 blue, 2 orange) at a cell. */
async function cubeRoom(page: Page, name: string, paint: 1 | 2, at: [number, number], start: [number, number]): Promise<void> {
  await freshApp(page);
  await newLevel(page, name);
  await buildRoom(page);
  await page.locator('[data-tool=box]').click();
  await page.getByTestId(`fly-box-${paint}`).click();
  await clickCell(page, ...at);
  await placeStartFinish(page, start, [10, 1]);
}

test('US-060: running into an orange cube bounces the player back', async ({ page }) => {
  await cubeRoom(page, 'Boing', 2, [5, 1], [0, 1]);
  await startPlaying(page);
  await page.keyboard.down('d');
  // holding right, the player still gets thrown back the other way off the cube
  await page.waitForFunction(() => window.__holes.sim!.player.vx < -200, undefined, { timeout: 5000 });
  await page.keyboard.up('d');
  const s = await page.evaluate(() => ({ x: window.__holes.sim!.player.x, cube: window.__holes.sim!.boxes[0].x }));
  expect(s.x).toBeLessThan(s.cube);
});

test('US-061: standing on a blue cube is slippery: let go and the player keeps sliding', async ({ page }) => {
  // the start is above the cube, so the player drops onto it
  await cubeRoom(page, 'Skate', 1, [3, 1], [3, -1]);
  await startPlaying(page);
  await page.waitForFunction(() => window.__holes.sim!.player.ground);
  expect(await page.evaluate(() => window.__holes.sim!.player.groundPaint)).toBe(1);
  await page.keyboard.down('d');
  await page.waitForTimeout(300);
  await page.keyboard.up('d');
  const tick = await page.evaluate(() => window.__holes.sim!.tick);
  await page.waitForFunction((t) => window.__holes.sim!.tick >= t + 6, tick);
  // on normal ground the player would have stopped within six ticks of letting go
  const s = await page.evaluate(() => ({ vx: window.__holes.sim!.player.vx, paint: window.__holes.sim!.player.groundPaint }));
  expect(s.paint).toBe(1);
  expect(s.vx).toBeGreaterThan(0);
});
