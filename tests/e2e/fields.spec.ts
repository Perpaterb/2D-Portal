import { test, expect, type Page } from '@playwright/test';
import { freshApp, newLevel, buildRoom, placeStartFinish, startPlaying, tool, drawLine, clickCell, aim, storedLevel, toScreen } from './helpers';

const T = 32;

type Obj = { kind: string; cx?: number; cy?: number; x?: number; y?: number; paint?: number };
async function savedObjects(page: Page, id: string): Promise<Obj[]> {
  const stored = (await storedLevel(page, id)) as { data: { objects: Obj[] } } | null;
  return stored?.data.objects ?? [];
}

/** Pixels in a canvas that are the disintegrator's violet (not the pink portal, not blue). */
async function violetPixels(page: Page, selector: string): Promise<number> {
  return page.locator(selector).first().evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
      if (b > r && b > g + 50 && r > g + 20) n++;
    }
    return n;
  });
}

/** A white room with a disintegrator column at x = 5, dragged from the floor to the ceiling. */
async function fieldRoom(page: Page, name: string): Promise<string> {
  await freshApp(page);
  const id = await newLevel(page, name);
  await buildRoom(page);
  await tool(page, 'f');
  await drawLine(page, [5, 1], [5, -4]);
  await expect.poll(async () => (await savedObjects(page, id)).filter((o) => o.kind === 'field').length).toBe(6);
  return id;
}

test('US-057: a dragged disintegrator line; the player walks through carrying a box, which is destroyed', async ({ page }) => {
  const id = await fieldRoom(page, 'Fizzle');
  await page.locator('[data-tool=box]').click();
  await page.getByTestId('fly-box-0').click();
  await clickCell(page, 1, 1);
  await placeStartFinish(page, [0, 1], [10, 1]);
  await expect.poll(async () => (await savedObjects(page, id)).filter((o) => o.kind === 'box').length).toBe(1);
  // drawn in the editor
  expect(await violetPixels(page, '[data-testid=editor-canvas]')).toBeGreaterThan(50);

  await startPlaying(page, async () => {
    await aim(page, 60, 0);
    await page.keyboard.press('e');
  });
  expect(await page.evaluate(() => window.__holes.sim!.player.holding)).not.toBeNull();
  // drawn in play
  expect(await violetPixels(page, '[data-testid=game-canvas]')).toBeGreaterThan(50);
  await page.keyboard.down('d');
  await expect(page.getByTestId('finish-overlay')).toBeVisible({ timeout: 10000 });
  await page.keyboard.up('d');
  const after = await page.evaluate(() => ({ boxes: window.__holes.sim!.boxes.length, holding: window.__holes.sim!.player.holding }));
  expect(after).toEqual({ boxes: 0, holding: null });

  // drawn in the thumbnail
  await page.keyboard.press('Escape');
  await page.getByTestId('back-to-menu').click();
  expect(await violetPixels(page, `[data-testid=level-row][data-level-id="${id}"] [data-testid=thumb]`)).toBeGreaterThan(5);
});

test('US-057: a portal shot goes through a disintegrator; walking into it closes both portals', async ({ page }) => {
  await fieldRoom(page, 'Grill');
  await placeStartFinish(page, [0, 1], [10, 1]);
  await startPlaying(page);
  // through the field to the white right wall
  await aim(page, 300, -10);
  await page.mouse.down({ button: 'left' });
  await page.mouse.up({ button: 'left' });
  await page.waitForFunction(() => !!window.__holes.sim!.portals[0]);
  expect(await page.evaluate(() => window.__holes.sim!.portals[0]!.cx)).toBe(13);
  await aim(page, -200, -10);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await page.waitForFunction(() => !!window.__holes.sim!.portals[1]);

  await page.keyboard.down('d');
  await page.waitForFunction(() => !window.__holes.sim!.portals[0] && !window.__holes.sim!.portals[1]);
  const x = await page.evaluate(() => window.__holes.sim!.player.x / 256);
  await page.keyboard.up('d');
  // closed as the player reached the field (x 160 to 192), not before
  expect(x).toBeGreaterThan(5 * T - 10);
  expect(x).toBeLessThan(6 * T + 10);
});

test('US-058: a spawner from its pop-out makes its orange cube, and makes it again each time a disintegrator destroys it', async ({ page }) => {
  await freshApp(page);
  const id = await newLevel(page, 'Spawner');
  await buildRoom(page);
  // a disintegrator in the floor row under the spawner
  await tool(page, 'f');
  await clickCell(page, 5, 1);
  await clickCell(page, 6, 1);
  await page.locator('[data-tool=spawner]').click();
  await expect(page.getByTestId('spawner-flyout')).toBeVisible();
  await page.getByTestId('fly-spawner-2').click();
  await expect(page.getByTestId('spawner-flyout')).toBeHidden();
  await expect(page.locator('[data-tool=spawner] .tool-label')).toHaveText('Orange cube spawner');
  // the frame snaps to the nearest grid corner
  const [sx, sy] = await toScreen(page, 6 * T + 5, -2 * T - 4);
  await page.mouse.click(sx, sy);
  await placeStartFinish(page, [0, 1], [10, 1]);
  await expect.poll(async () => (await savedObjects(page, id)).find((o) => o.kind === 'spawner')).toMatchObject({ x: 6 * T, y: -2 * T, paint: 2 });

  // the choice survives a reload, and the box tool keeps its own
  await page.reload();
  await expect(page.locator('[data-tool=spawner] .tool-label')).toHaveText('Orange cube spawner');
  await expect(page.locator('[data-tool=box] .tool-label')).toHaveText('Box');

  await startPlaying(page);
  const first = await page.evaluate(() => window.__holes.sim!.boxes.map((b) => ({ paint: b.paint, x: b.x })));
  expect(first.length).toBeLessThanOrEqual(1);
  // over three seconds new cubes keep appearing (each cube object is tagged the first time it is
  // seen, so a bounce never counts): never more than one at a time, always orange
  let cubes = 0;
  for (let i = 0; i < 50; i++) {
    const seen = await page.evaluate(() => {
      const bs = window.__holes.sim!.boxes as { paint: number; seen?: boolean }[];
      const fresh = bs.filter((b) => !b.seen).length;
      for (const b of bs) b.seen = true;
      return { n: bs.length, fresh, paints: bs.map((b) => b.paint) };
    });
    expect(seen.n).toBeLessThanOrEqual(1);
    for (const p of seen.paints) expect(p).toBe(2);
    cubes += seen.fresh;
    await page.waitForTimeout(60);
  }
  const respawns = cubes - 1;
  expect(respawns).toBeGreaterThanOrEqual(2);
});
