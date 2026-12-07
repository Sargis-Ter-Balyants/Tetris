import { cpus, platform, release } from 'node:os';
import { chromium } from 'playwright';
import { Game } from '../../src/game/engine.ts';
import { planDrop } from '../route.ts';

const url = process.env.ARCADE_URL ?? 'http://127.0.0.1:48173/';
const durationMs = Number(process.env.PROFILE_MS ?? 180_000);
const cadence = 600;
const route = [];
const model = new Game('zen', 4);
const codes = { left: 'ArrowLeft', right: 'ArrowRight', cw: 'ArrowUp', hard: 'Space' };
model.start();
for (let i = 0; i < Math.ceil(durationMs / cadence) + 2; i++) {
  const actions = planDrop(model);
  if (!actions.length) throw new Error(`Profile route overflowed at piece ${i}`);
  for (const action of actions) model.act(action);
  route.push(actions.map((action) => codes[action]));
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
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
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem(
      'fathom-circuit:v1',
      JSON.stringify({ version: 1, settings: { sfx: 45, music: 25 } }),
    );
  });
  await page.reload();
  await page.getByRole('button', { name: /Zen/ }).click();
  await page.getByRole('button', { name: 'Play Zen' }).click();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  const initialHeap = (await cdp.send('Runtime.getHeapUsage')).usedSize;

  const result = await page.evaluate(
    ({ route, cadence, durationMs }) =>
      new Promise((resolve, reject) => {
        const frames = [];
        const latencies = [];
        const drawTimes = [];
        const native = CanvasRenderingContext2D.prototype.drawImage;
        let pendingInput = null;
        CanvasRenderingContext2D.prototype.drawImage = function (...params) {
          if (this.canvas.id === 'board') {
            if (pendingInput !== null) {
              latencies.push(performance.now() - pendingInput);
              pendingInput = null;
            }
            const start = performance.now();
            native.apply(this, params);
            drawTimes.push(performance.now() - start);
          } else native.apply(this, params);
        };
        const start = performance.now();
        let lastFrame = start;
        let drop = 0;
        let action = 0;
        let nextDrop = start;
        let inputs = 0;
        const step = (now) => {
          if (document.querySelector('.cabinet').dataset.status !== 'playing') {
            CanvasRenderingContext2D.prototype.drawImage = native;
            reject(new Error(`The run ended after ${drop} drops`));
            return;
          }
          frames.push(Math.max(0, now - lastFrame));
          lastFrame = now;
          if (now - start >= durationMs) {
            CanvasRenderingContext2D.prototype.drawImage = native;
            resolve({ durationMs: now - start, frames, latencies, drawTimes, inputs, drops: drop });
            return;
          }
          if (now >= nextDrop) {
            const code = route[drop][action++];
            pendingInput = performance.now();
            document.dispatchEvent(
              new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }),
            );
            document.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
            inputs++;
            if (action === route[drop].length) {
              action = 0;
              drop++;
              nextDrop = start + drop * cadence;
            }
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    { route, cadence, durationMs },
  );

  await cdp.send('HeapProfiler.collectGarbage');
  const finalHeap = (await cdp.send('Runtime.getHeapUsage')).usedSize;
  const summarize = (samples) => {
    const sorted = [...samples].sort((a, b) => a - b);
    const percentile = (p) => Number(sorted[Math.floor((sorted.length - 1) * p)].toFixed(2));
    return {
      samples: sorted.length,
      median: percentile(0.5),
      p95: percentile(0.95),
      max: percentile(1),
    };
  };
  console.log(
    JSON.stringify(
      {
        system: `${platform()} ${release()}, ${cpus()[0].model}`,
        chromium: browser.version(),
        viewport: '1440 × 900',
        durationMs: Math.round(result.durationMs),
        drops: result.drops,
        inputs: result.inputs,
        lines: await page.locator('#lines').textContent(),
        frameIntervalsMs: summarize(result.frames),
        inputToFirstBoardDrawMs: summarize(result.latencies),
        boardGridBlitMs: summarize(result.drawTimes),
        postGcJsHeapBytes: {
          initial: initialHeap,
          final: finalHeap,
          delta: finalHeap - initialHeap,
        },
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
