import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { Game, type Action } from '../../src/game/engine.ts';
import { planDrop } from '../route.ts';
import { boardImage, choose, freezeClock, seedBrowser, sendActions, status } from './helpers.ts';

test.beforeEach(async ({ page }) => {
  await seedBrowser(page);
  await freezeClock(page);
  await page.goto('/');
  await page.clock.runFor(25);
});

test('keyboard movement, both rotations, hold, hard drop, pause and clean restart', async ({
  page,
}) => {
  const javascriptErrors: string[] = [];
  page.on('pageerror', (error) => javascriptErrors.push(error.message));
  await page.getByRole('button', { name: 'Play Classic' }).click();
  await page.clock.runFor(25);
  await status(page, 'playing');
  const original = await boardImage(page);
  await page.keyboard.down('ArrowLeft');
  await page.clock.runFor(250);
  await page.keyboard.up('ArrowLeft');
  expect(await boardImage(page)).not.toBe(original);
  await page.keyboard.press('x');
  await page.clock.runFor(25);
  const rotated = await boardImage(page);
  await page.keyboard.press('z');
  await page.clock.runFor(25);
  expect(await boardImage(page)).not.toBe(rotated);
  await page.keyboard.press('c');
  await page.clock.runFor(25);
  await expect(page.locator('#hold-piece')).toHaveAttribute(
    'aria-label',
    'Hold: T, used for this piece',
  );
  await page.keyboard.press('c');
  await expect(page.locator('#hold-piece')).toHaveAttribute(
    'aria-label',
    'Hold: T, used for this piece',
  );
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.clock.runFor(25);
  expect(Number(await page.locator('#score').textContent())).toBeGreaterThan(2);
  await page.keyboard.press('Escape');
  await status(page, 'paused');
  const time = await page.locator('#clock').textContent();
  await page.clock.runFor(3500);
  await expect(page.locator('#clock')).toHaveText(time!);
  await page.keyboard.press('Escape');
  await status(page, 'playing');
  await page.getByRole('button', { name: 'Restart' }).click();
  await page.clock.runFor(25);
  await expect(page.locator('#score')).toHaveText('0');
  await expect(page.locator('#hold-piece')).toHaveAttribute('aria-label', 'Hold: empty');
  expect(javascriptErrors).toEqual([]);
});

test('focus loss releases a held key and stops the clock until resumed', async ({ page }) => {
  await page.getByRole('button', { name: 'Play Classic' }).click();
  await page.keyboard.down('ArrowRight');
  await page.clock.runFor(100);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await status(page, 'paused');
  await page.clock.runFor(500);
  await page.getByRole('button', { name: 'Resume game' }).click();
  await page.clock.runFor(25);
  const before = await boardImage(page);
  await page.clock.runFor(380);
  expect(await boardImage(page)).toBe(before);
  await page.keyboard.up('ArrowRight');
});

test('rapid input ends a run once and its record survives a reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Play Classic' }).click();
  await sendActions(
    page,
    Array.from({ length: 70 }, () => 'hard'),
  );
  await page.clock.runFor(50);
  await status(page, 'over');
  await expect(page.getByRole('heading', { name: 'Stack overflow' })).toBeVisible();
  await expect(page.locator('#record-runs')).toHaveText('1');
  await page.clock.runFor(5000);
  await expect(page.locator('#record-runs')).toHaveText('1');
  const score = await page.locator('#record-value').textContent();
  await page.reload();
  await expect(page.locator('#record-value')).toHaveText(score!);
  await choose(page, 'Zen');
  await expect(page.locator('#record-runs')).toHaveText('0');
});

test('Sprint victory saves a best time and Ultra expires through the active timer', async ({
  page,
}) => {
  await choose(page, 'Sprint');
  await page.getByRole('button', { name: 'Play Sprint' }).click();
  const actions: Action[] = [];
  await page.clock.runFor(1420);
  const timedSprint = new Game('sprint', 4);
  timedSprint.start();
  timedSprint.advance(1420);
  for (let piece = 0; piece < 180 && timedSprint.status === 'playing'; piece++) {
    const next = planDrop(timedSprint);
    for (const action of next) timedSprint.act(action);
    actions.push(...next);
  }
  await sendActions(page, actions);
  await page.clock.runFor(20);
  await status(page, 'finished');
  await expect(page.getByRole('heading', { name: 'Sprint complete' })).toBeVisible();
  await expect(page.locator('#record-value')).toHaveText(/^00:01\.\d{2}$/);

  await choose(page, 'Ultra');
  await page.getByRole('button', { name: 'Play Ultra' }).click();
  const ultra = new Game('ultra', 4);
  ultra.start();
  await expect(page.locator('#clock')).toHaveText('02:30');
  for (let i = 0; i < 199; i++) {
    const next = planDrop(ultra);
    for (const action of next) ultra.act(action);
    ultra.advance(750);
    await sendActions(page, next);
    await page.clock.fastForward(750);
  }
  await page.clock.fastForward(800);
  await status(page, 'finished');
  await expect(page.getByRole('heading', { name: 'Time’s up' })).toBeVisible();
  await expect(page.locator('#clock')).toHaveText('00:00');
});

test('theme, focus view, CRT, and remapped controls survive reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Focus' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByLabel('Theme').selectOption('frost');
  await dialog.getByLabel('CRT scanlines').uncheck();
  await dialog.getByLabel('Reduced motion').check();
  await dialog.getByRole('button', { name: /Move left, currently/ }).click();
  await page.keyboard.press('d');
  await dialog.getByRole('button', { name: 'Close settings' }).click();
  await page.reload();
  await page.clock.runFor(20);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'frost');
  await expect(page.locator('html')).toHaveAttribute('data-view', 'focus');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await expect(page.locator('html')).toHaveAttribute('data-crt', 'false');
  await page.getByRole('button', { name: 'Play Classic' }).click();
  await page.clock.runFor(20);
  const original = await boardImage(page);
  await page.keyboard.press('ArrowLeft');
  await page.clock.runFor(20);
  expect(await boardImage(page)).toBe(original);
  await page.keyboard.press('d');
  await page.clock.runFor(20);
  expect(await boardImage(page)).not.toBe(original);
});

test('passes the automated accessibility scan on start and settings screens', async ({ page }) => {
  await page.clock.resume();
  const start = await new AxeBuilder({ page }).analyze();
  expect(
    start.violations.map((violation) => ({
      id: violation.id,
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = await new AxeBuilder({ page }).analyze();
  expect(
    settings.violations.map((violation) => ({
      id: violation.id,
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
});

test('standard gamepad mapping handles hold, hard drop and pause', async ({ page }) => {
  await page.evaluate(() => {
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false }));
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => [{ index: 0, mapping: 'standard', axes: [0, 0], buttons }],
    });
    window.addEventListener('arcade-test-pad', (event) => {
      const { button, pressed } = (event as CustomEvent<{ button: number; pressed: boolean }>)
        .detail;
      buttons[button]!.pressed = pressed;
    });
  });
  const tap = async (button: number) => {
    for (const pressed of [true, false]) {
      await page.evaluate(
        (detail) => window.dispatchEvent(new CustomEvent('arcade-test-pad', { detail })),
        { button, pressed },
      );
      await page.clock.runFor(25);
    }
  };
  await page.getByRole('button', { name: 'Play Classic' }).click();
  await page.clock.runFor(25);
  await tap(4);
  await expect(page.locator('#hold-piece')).toHaveAttribute(
    'aria-label',
    'Hold: T, used for this piece',
  );
  await tap(12);
  expect(Number(await page.locator('#score').textContent())).toBeGreaterThan(0);
  await tap(9);
  await status(page, 'paused');
  await tap(9);
  await status(page, 'playing');
});
