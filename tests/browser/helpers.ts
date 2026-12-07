import { expect, type Page } from '@playwright/test';
import type { Action } from '../../src/game/engine.ts';

export const KEY_CODES: Record<Action, string> = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  soft: 'ArrowDown',
  hard: 'Space',
  cw: 'ArrowUp',
  ccw: 'KeyZ',
  hold: 'KeyC',
};

export async function seedBrowser(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (array) => {
      if (array instanceof Uint32Array && array.length === 1) {
        array[0] = 4;
        return array;
      }
      return random(array);
    };
  });
}

export async function freezeClock(page: Page): Promise<void> {
  const start = Date.now();
  await page.clock.install({ time: start });
  await page.clock.pauseAt(start + 1000);
}

export async function sendActions(page: Page, actions: readonly Action[]): Promise<void> {
  await page.evaluate(
    (keys) => {
      for (const code of keys) {
        document.dispatchEvent(
          new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }),
        );
        document.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
      }
    },
    actions.map((action) => KEY_CODES[action]),
  );
}

export function boardImage(page: Page): Promise<string> {
  return page.locator('#board').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
}

export async function status(page: Page, expected: string): Promise<void> {
  await expect(page.locator('.cabinet')).toHaveAttribute('data-status', expected);
}

export async function choose(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
}
