import { test, expect, type Page } from '@playwright/test';
import { freshApp, newLevel, buildRoom, placeStartFinish, startPlaying, tool, drawLine, clickCell, aim, storedLevel } from './helpers';

const T = 32;

/** Picks a box kind from the Box pop-out: 0 plain, 1 blue cube, 2 orange cube. */
async function pickBox(page: Page, paint: 0 | 1 | 2): Promise<void> {
  await page.locator('[data-tool=box]').click();
  await expect(page.getByTestId('box-flyout')).toBeVisible();
  await page.getByTestId(`fly-box-${paint}`).click();
  await expect(page.getByTestId('box-flyout')).toBeHidden();
}

/** The saved paint of each box in a level, in order ('' for a plain box), once the editor has saved. */
async function boxPaints(page: Page, id: string): Promise<string[]> {
  const stored = (await storedLevel(page, id)) as { data: { objects: { kind: string; paint?: number }[] } } | null;
  return (stored?.data.objects ?? []).filter((o) => o.kind === 'box').map((o) => String(o.paint ?? ''));
}

async function cube(page: Page): Promise<{ x: number; y: number; vx: number; vy: number; held: boolean }> {
  return page.evaluate(() => {
    const b = window.__holes.sim!.boxes[0];
    return { x: b.x, y: b.y, vx: b.vx, vy: b.vy, held: b.held };
  });
}

for (const [name, key] of [['blue', 'b'], ['orange', 'o']] as const) {
  test(`US-052: a portal fired at ${name === "orange" ? "an" : "a"} ${name} wall built in the editor opens on it`, async ({ page }) => {
    await freshApp(page);
    await newLevel(page, `${name} wall`);
    await buildRoom(page);
    // the left wall becomes the colour, the rest stays white
    await tool(page, key);
    await drawLine(page, [-3, -4], [-3, 1]);
    await placeStartFinish(page, [2, 1], [10, 1]);
    await startPlaying(page);
    await aim(page, -200, -10);
    await page.mouse.down({ button: 'left' });
    await page.mouse.up({ button: 'left' });
    await page.waitForFunction(() => !!window.__holes.sim!.portals[0]);
    const p = await page.evaluate(() => window.__holes.sim!.portals[0]!);
    expect(p).toMatchObject({ cx: -3, n: 0 });
  });
}

test('US-052: a portal fired at a bare dark grey wall still does not open', async ({ page }) => {
  await freshApp(page);
  await newLevel(page, 'dark wall');
  await buildRoom(page);
  await tool(page, '2');
  await drawLine(page, [-3, -4], [-3, 1]);
  await placeStartFinish(page, [2, 1], [10, 1]);
  await startPlaying(page);
  await aim(page, -200, -10);
  await page.mouse.down({ button: 'left' });
  await page.mouse.up({ button: 'left' });
  await page.waitForFunction(() => !!window.__holes.sim!.lastShot);
  expect(await page.evaluate(() => window.__holes.sim!.lastShot!.ok)).toBe(false);
  expect(await page.evaluate(() => window.__holes.sim!.portals[0])).toBeNull();
});

/** Carries the box from beside the start, runs right and lets go while running. Returns its speed 1 s later. */
async function throwAndWatch(page: Page, paint: 0 | 1): Promise<number[]> {
  await freshApp(page);
  await newLevel(page, paint ? 'Blue cube' : 'Plain box');
  await tool(page, '2'); // a dark floor everywhere: no paint for anything to slide on
  await drawLine(page, [-3, 2], [19, 2]);
  await drawLine(page, [-3, -4], [-3, 1]);
  await drawLine(page, [19, -4], [19, 1]);
  await pickBox(page, paint);
  await clickCell(page, 0, 1);
  await placeStartFinish(page, [-1, 1], [17, 1]);
  const levelId = (/#\/edit\/([\w-]+)/.exec(page.url()))![1];
  await expect.poll(async () => (await boxPaints(page, levelId)).join()).toBe(paint ? String(paint) : '');
  await startPlaying(page, async () => {
    await aim(page, 60, 0);
    await page.keyboard.press('e'); // pick it up: the first action
  });
  expect((await cube(page)).held).toBe(true);
  await page.keyboard.down('d');
  await page.waitForTimeout(500);
  await page.keyboard.press('e'); // let go while running
  await page.keyboard.up('d');
  await page.waitForFunction(() => !window.__holes.sim!.boxes[0].held);
  await page.waitForTimeout(700); // land and slide
  const speeds: number[] = [];
  for (let i = 0; i < 5; i++) {
    speeds.push((await cube(page)).vx);
    await page.waitForTimeout(80);
  }
  return speeds;
}

test('US-053: a blue cube thrown along a dark floor keeps sliding; a plain box stops', async ({ page }) => {
  const plain = await throwAndWatch(page, 0);
  expect(plain.every((v) => v === 0)).toBe(true);
  const blue = await throwAndWatch(page, 1);
  expect(blue.every((v) => v > 0)).toBe(true);
  expect(new Set(blue).size).toBe(1); // not slowing down at all
});

test('US-054: an orange cube dropped in the air keeps bouncing off the floor', async ({ page }) => {
  await freshApp(page);
  await newLevel(page, 'Orange cube');
  await tool(page, '2');
  await drawLine(page, [-3, 2], [13, 2]);
  await pickBox(page, 2);
  await clickCell(page, 6, -2); // three cells up in the air
  await placeStartFinish(page, [0, 1], [11, 1]);
  await startPlaying(page);
  // over two seconds it goes up and down more than once, and still gets well off the floor
  let flips = 0;
  let lastUp = false;
  let highest = Infinity;
  for (let i = 0; i < 40; i++) {
    const b = await cube(page);
    const up = b.vy < 0;
    if (up !== lastUp) flips++;
    lastUp = up;
    if (i > 20) highest = Math.min(highest, b.y);
    await page.waitForTimeout(60);
  }
  expect(flips).toBeGreaterThanOrEqual(3);
  expect(highest).toBeLessThan(1 * T * 256); // above the cell over the floor (y = 1) late in the test
});

test('US-055: the Box pop-out offers box, blue cube and orange cube, remembers the choice, and draws them in colour', async ({ page }) => {
  await freshApp(page);
  const id = await newLevel(page, 'Cubes');
  await buildRoom(page);
  await placeStartFinish(page);
  await pickBox(page, 2);
  await expect(page.locator('[data-tool=box] .tool-label')).toHaveText('Orange cube');
  await clickCell(page, 4, 1);
  // key 5 places the remembered choice too
  await page.getByTestId('editor-canvas').hover({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Escape');
  await tool(page, '5');
  await clickCell(page, 6, 1);
  await pickBox(page, 1);
  await clickCell(page, 8, 1);
  await expect.poll(async () => (await boxPaints(page, id)).join()).toBe('2,2,1');

  // the choice survives a reload of the editor
  await page.reload();
  await expect(page.locator('[data-tool=box] .tool-label')).toHaveText('Blue cube');

  // the thumbnail shows both colours (the room is white, so blue and orange pixels come from the cubes)
  await page.getByTestId('back-to-menu').click();
  const found = await page.locator(`[data-testid=level-row][data-level-id="${id}"] [data-testid=thumb]`).evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let blue = 0;
    let orange = 0;
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
      if (b > 180 && r < 90 && g > 80 && g < 160) blue++;
      if (r > 200 && g > 100 && g < 170 && b < 80) orange++;
    }
    return { blue, orange };
  });
  expect(found.blue).toBeGreaterThan(0);
  expect(found.orange).toBeGreaterThan(0);
});
