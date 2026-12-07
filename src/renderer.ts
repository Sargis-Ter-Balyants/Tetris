import { HEIGHT, WIDTH } from './game/board.ts';
import type { Game } from './game/engine.ts';
import { cellsOf, type Kind } from './game/pieces.ts';
import type { Theme } from './platform/storage.ts';

const PALETTES: Record<Theme, Record<Kind, string>> = {
  neon: {
    I: '#47e6c6',
    O: '#ffba69',
    T: '#c08bff',
    S: '#f77ab5',
    Z: '#f6e270',
    J: '#689bff',
    L: '#99e778',
  },
  frost: {
    I: '#8ffff2',
    O: '#c1f255',
    T: '#92a8ff',
    S: '#ffa9da',
    Z: '#e2e4ff',
    J: '#7bd0ff',
    L: '#7af3a4',
  },
  ember: {
    I: '#ffc77e',
    O: '#ffe784',
    T: '#e9a5ff',
    S: '#ff82a0',
    Z: '#eb9d79',
    J: '#8bcaed',
    L: '#d5e585',
  },
};

const ATTRACT: readonly Partial<Record<number, Kind>>[] = [
  { 0: 'J', 1: 'J', 2: 'J', 3: 'I', 4: 'I', 5: 'I', 6: 'I', 8: 'S', 9: 'S', 10: 'Z', 11: 'Z' },
  { 0: 'J', 2: 'T', 3: 'T', 4: 'T', 6: 'O', 7: 'O', 9: 'S', 10: 'S', 11: 'Z' },
  { 1: 'L', 2: 'L', 3: 'T', 6: 'O', 7: 'O', 10: 'Z', 11: 'Z' },
  { 2: 'L', 5: 'I', 9: 'T', 10: 'T', 11: 'T' },
  { 2: 'L', 5: 'I', 10: 'T' },
  { 5: 'I' },
  { 5: 'I' },
];

export interface ClearEffect {
  rows: readonly number[];
  start: number;
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private grid: HTMLCanvasElement;
  private readonly sizeObserver: ResizeObserver;
  private dirtySize = true;
  private lastVersion = -1;
  private lastGame: Game | null = null;
  private lastTheme: Theme | null = null;
  private lastStatus = '';
  private lastEffect = false;
  private lastDpr = 0;
  private lastPreviews = '';

  constructor(
    private board: HTMLCanvasElement,
    private previews: HTMLCanvasElement[],
  ) {
    this.ctx = board.getContext('2d', { alpha: false })!;
    this.grid = document.createElement('canvas');
    this.sizeObserver = new ResizeObserver(() => {
      this.dirtySize = true;
    });
    this.sizeObserver.observe(board);
    for (const preview of previews) this.sizeObserver.observe(preview);
  }

  draw(game: Game, theme: Theme, now: number, effect: ClearEffect | null): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const age = effect ? now - effect.start : Infinity;
    const animating = age < 260;
    const resize = this.dirtySize || dpr !== this.lastDpr;
    if (resize) {
      for (const canvas of [this.board, ...this.previews]) this.resize(canvas, dpr);
      this.cacheGrid();
      this.lastDpr = dpr;
      this.dirtySize = false;
    }

    const changed =
      game !== this.lastGame ||
      game.version !== this.lastVersion ||
      theme !== this.lastTheme ||
      game.status !== this.lastStatus;
    if (resize || changed || animating || this.lastEffect) {
      const { ctx, board } = this;
      const width = board.width / WIDTH;
      const height = board.height / HEIGHT;
      const palette = PALETTES[theme];
      const cell = (x: number, y: number, kind: Kind, ghost = false) =>
        drawBlock(ctx, x * width, y * height, width, height, palette[kind], ghost);
      ctx.drawImage(this.grid, 0, 0);
      if (game.status === 'ready') {
        ctx.globalAlpha = 0.48;
        ATTRACT.forEach((row, index) => {
          for (let x = 0; x < WIDTH; x++) {
            const kind = row[x];
            if (kind) cell(x, HEIGHT - 1 - index, kind);
          }
        });
        ctx.globalAlpha = 1;
      } else {
        game.board.forEach((row, y) =>
          row.forEach((kind, x) => {
            if (kind) cell(x, y, kind);
          }),
        );
        const piece = game.piece;
        if (piece) {
          const y = game.ghostY!;
          const cells = cellsOf(piece.kind, piece.rotation);
          if (y !== piece.y)
            for (const [dx, dy] of cells) cell(piece.x + dx, y + dy, piece.kind, true);
          for (const [dx, dy] of cells) cell(piece.x + dx, piece.y + dy, piece.kind);
        }
      }
      if (effect && animating) {
        const progress = Math.max(0, age) / 260;
        ctx.fillStyle = `rgba(105,246,234,${(1 - progress) * 0.5})`;
        for (const row of effect.rows) {
          const span = board.width * (0.58 + progress * 0.42);
          ctx.fillRect((board.width - span) / 2, row * height + height * 0.23, span, height * 0.54);
        }
      }
    }

    if (changed || resize) {
      const next = game.status === 'ready' ? (['T', 'I', 'O'] as const) : game.next;
      const pieces = [game.hold, ...next];
      const previewKey = `${theme}:${game.canHold}:${pieces.join(',')}`;
      if (resize || this.lastPreviews !== previewKey) {
        this.previews.forEach((canvas, i) =>
          this.drawPreview(canvas, pieces[i] ?? null, theme, i === 0 && !game.canHold),
        );
        this.lastPreviews = previewKey;
      }
    }
    this.lastGame = game;
    this.lastTheme = theme;
    this.lastStatus = game.status;
    this.lastVersion = game.version;
    this.lastEffect = animating;
  }

  private resize(canvas: HTMLCanvasElement, dpr: number): void {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }

  private cacheGrid(): void {
    const { width, height } = this.board;
    this.grid.width = width;
    this.grid.height = height;
    const ctx = this.grid.getContext('2d')!;
    const wash = ctx.createLinearGradient(0, 0, width, height);
    wash.addColorStop(0, '#101221');
    wash.addColorStop(1, '#0b0d17');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#212438';
    for (let x = 1; x < WIDTH; x++) ctx.fillRect(Math.floor((x * width) / WIDTH), 0, 1, height);
    for (let y = 1; y < HEIGHT; y++) ctx.fillRect(0, Math.floor((y * height) / HEIGHT), width, 1);
  }

  private drawPreview(
    canvas: HTMLCanvasElement,
    kind: Kind | null,
    theme: Theme,
    used: boolean,
  ): void {
    const ctx = canvas.getContext('2d')!;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    const name = canvas.id === 'hold-piece' ? 'Hold' : `Next ${Number(canvas.id.at(-1)) + 1}`;
    canvas.setAttribute(
      'aria-label',
      `${name}: ${kind ?? 'empty'}${used ? ', used for this piece' : ''}`,
    );
    if (!kind) {
      ctx.fillStyle = '#5b6079';
      ctx.fillRect(width * 0.42, height * 0.49, width * 0.16, Math.max(1, height * 0.04));
      return;
    }
    const cells = cellsOf(kind);
    const left = Math.min(...cells.map(([x]) => x));
    const top = Math.min(...cells.map(([, y]) => y));
    const maxX = Math.max(...cells.map(([x]) => x));
    const maxY = Math.max(...cells.map(([, y]) => y));
    const size = Math.min(width / 5, height / 3);
    const offsetX = (width - (maxX - left + 1) * size) / 2;
    const offsetY = (height - (maxY - top + 1) * size) / 2;
    ctx.globalAlpha = used ? 0.58 : 1;
    for (const [x, y] of cells) {
      drawBlock(
        ctx,
        offsetX + (x - left) * size,
        offsetY + (y - top) * size,
        size,
        size,
        PALETTES[theme][kind],
      );
    }
    ctx.globalAlpha = 1;
  }
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  ghost = false,
): void {
  const inset = Math.max(0.7, width * 0.052);
  const w = width - inset * 2;
  const h = height - inset * 2;
  const radius = Math.max(0.7, w * 0.12);
  x += inset;
  y += inset;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  if (ghost) {
    ctx.fillStyle = `${color}13`;
    ctx.strokeStyle = `${color}9c`;
    ctx.lineWidth = Math.max(1, w * 0.057);
    ctx.fill();
    ctx.stroke();
    return;
  }
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = '#120a2942';
  ctx.fillRect(x + w * 0.13, y + h * 0.7, w * 0.74, h * 0.18);
  ctx.fillStyle = '#ffffff73';
  ctx.fillRect(x + w * 0.13, y + h * 0.12, w * 0.7, Math.max(0.7, h * 0.09));
  ctx.fillStyle = '#0b092723';
  ctx.fillRect(x + w * 0.18, y + h * 0.29, w * 0.62, h * 0.34);
}
