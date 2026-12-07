import { chromium, devices } from 'playwright';
import { Game } from '../src/game/engine.ts';
import { planDrop } from '../tests/route.ts';

const url = process.env.ARCADE_URL ?? 'http://127.0.0.1:48173/';
const browser = await chromium.launch();
const codes = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  cw: 'ArrowUp',
  hard: 'Space',
  hold: 'KeyC',
  ccw: 'KeyZ',
};

async function capture(options, name, pieces, focus = false) {
  const page = await browser.newPage(options);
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
  const start = Date.now();
  await page.clock.install({ time: start });
  await page.clock.pauseAt(start + 1000);
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(25);
  if (!pieces) {
    await page.screenshot({
      path: `docs/screenshots/${name}.jpg`,
      quality: 88,
      fullPage: true,
      scale: 'css',
    });
    await page.close();
    return null;
  }
  if (focus) await page.getByRole('button', { name: 'Focus' }).click();
  await page.getByRole('button', { name: 'Play Classic' }).click();
  const model = new Game('classic', 4);
  model.start();
  model.act('hold');
  const commands = [['hold']];
  for (let i = 0; i < pieces; i++) {
    const route = i >= pieces - 13 ? ['hard'] : planDrop(model);
    if (i >= pieces - 13) {
      const side = i % 3 === 0 ? 'left' : 'right';
      route.unshift(...Array(1 + ((i * 5) % 7)).fill(side));
      if (i % 3) route.unshift('cw');
    }
    for (const action of route) model.act(action);
    if (model.status !== 'playing') throw new Error('Screenshot route overflowed');
    commands.push(route);
    if (i < pieces - 1) model.advance(550);
  }
  for (const [index, actions] of commands.entries()) {
    await page.evaluate(
      (keys) => {
        for (const code of keys) {
          document.dispatchEvent(
            new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }),
          );
          document.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
        }
      },
      actions.map((action) => codes[action]),
    );
    if (index > 0 && index < commands.length - 1) await page.clock.fastForward(550);
  }
  await page.clock.runFor(450);
  await page.screenshot({
    path: `docs/screenshots/${name}.jpg`,
    quality: 89,
    fullPage: true,
    scale: 'css',
  });
  const board = await page.locator('#board').evaluate((canvas) => canvas.toDataURL());
  await page.close();
  return board;
}

try {
  const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
  const handset = {
    ...devices['iPhone 13'],
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  };
  await capture(desktop, 'cabinet-start');
  const board = await capture(desktop, 'cabinet-gameplay', 56);
  await capture(handset, 'mobile-gameplay', 51);
  await capture({ ...handset, viewport: { width: 750, height: 342 } }, 'landscape-focus', 46, true);

  const share = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await share.goto(url);
  await share.setContent(`
    <!doctype html>
    <html lang="en"><head><meta charset="utf-8"><title>Fathom Circuit social preview</title>
    <style>
      @font-face {font-family: Space; src: url('./brand/space-grotesk.woff2')} *{box-sizing:border-box}
      body{margin:0;color:#f4eaff;background:#110c1d url('./brand/arcade-room.jpg') center/cover;font-family:Space,sans-serif}
      main{height:630px;display:flex;align-items:center;justify-content:space-between;padding:55px 146px 55px 126px;background:linear-gradient(90deg,#100a1bea,#11091d65)}
      header{width:610px} h1{font-size:112px;line-height:.86;letter-spacing:-.088em;margin:20px 0 27px} h1 span{color:#cfabff}
      p{color:#b6fff0;font:700 18px/1.3 monospace;text-transform:uppercase;letter-spacing:.23em;margin:0}
      .mark{width:78px;filter:drop-shadow(0 0 18px #a663ff88)}
      .panel{border:2px solid #9a69d8;border-radius:20px;padding:12px;background:#21132e;transform:rotate(7deg);box-shadow:0 0 45px #8617f68c}
      .board{width:239px;height:438px;object-fit:fill;display:block;border-radius:8px;border:1px solid #9561c9}
    </style></head>
    <body><main><header><img class="mark" src="./brand/circuit-mark.png" alt="">
    <h1>Fathom<br><span>Circuit</span></h1><p>Falling-block arcade</p></header>
    <div class="panel"><img class="board" src="${board}" alt="A live Fathom Circuit playfield"></div></main></body></html>
  `);
  await share.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (image) => image.decode()));
  });
  await share.screenshot({ path: 'public/brand/social-preview.jpg', quality: 89 });
} finally {
  await browser.close();
}
