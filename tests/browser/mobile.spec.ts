import { expect, test } from '@playwright/test';
import { boardImage, choose, seedBrowser, status } from './helpers.ts';

test('portrait touch plays, updates hold and score, and fits the viewport width', async ({
  page,
}) => {
  await seedBrowser(page);
  await page.goto('/');
  await choose(page, 'Zen');
  await page.getByRole('button', { name: 'Play Zen' }).tap();
  await status(page, 'playing');
  const before = await boardImage(page);
  await page.getByRole('button', { name: 'Move left' }).tap();
  await page.getByRole('button', { name: 'Rotate counterclockwise' }).tap();
  await expect.poll(() => boardImage(page)).not.toBe(before);
  await page.getByRole('button', { name: 'Hold piece' }).tap();
  await expect(page.locator('#hold-piece')).toHaveAttribute(
    'aria-label',
    'Hold: T, used for this piece',
  );
  await page.getByRole('button', { name: 'Hard drop' }).tap();
  await expect
    .poll(async () => Number(await page.locator('#score').textContent()))
    .toBeGreaterThan(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(1);
});

test('short landscape shows the full start button and keeps game controls reachable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 750, height: 342 });
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Play Classic' });
  await expect(start).toBeInViewport({ ratio: 1 });
  const frame = await page.locator('.board-frame').boundingBox();
  const button = await start.boundingBox();
  expect(button!.y + button!.height).toBeLessThanOrEqual(frame!.y + frame!.height);
  await start.tap();
  await status(page, 'playing');
  const drop = page.getByRole('button', { name: 'Hard drop' });
  await expect(drop).toBeInViewport({ ratio: 1 });
  await drop.tap();
  await expect
    .poll(async () => Number(await page.locator('#score').textContent()))
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Pause' }).tap();
  await status(page, 'paused');
  await page.getByRole('button', { name: 'Resume game' }).tap();
  await status(page, 'playing');
});
