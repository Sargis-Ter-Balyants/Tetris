import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const marks = await page.evaluate(() =>
    [128, 32].map((size) => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.scale(size / 128, size / 128);
      const base = ctx.createLinearGradient(3, 3, 122, 126);
      base.addColorStop(0, '#302044');
      base.addColorStop(1, '#151325');
      ctx.beginPath();
      ctx.roundRect(3, 3, 122, 122, 25);
      ctx.fillStyle = base;
      ctx.fill();
      ctx.strokeStyle = '#965dce';
      ctx.lineWidth = 4;
      ctx.stroke();

      const tiles = [
        [4, 0, '#77eee5'],
        [3, 1, '#77eee5'],
        [4, 1, '#a4fff6'],
        [2, 1, '#c390ff'],
        [2, 2, '#c390ff'],
        [1, 3, '#d1a3ff'],
        [2, 3, '#dfa5fa'],
        [0, 4, '#f88cd3'],
        [1, 4, '#f8a6e0'],
      ];
      for (const [x, y, color] of tiles) {
        const left = 20 + x * 18;
        const top = 20 + y * 18;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(left, top, 16, 16, 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff5c';
        ctx.fillRect(left + 2, top + 2, 12, 2);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }),
  );
  for (const [index, name] of ['circuit-mark.png', 'favicon.png'].entries()) {
    await writeFile(
      new URL(`../public/brand/${name}`, import.meta.url),
      Buffer.from(marks[index], 'base64'),
    );
  }
} finally {
  await browser.close();
}
