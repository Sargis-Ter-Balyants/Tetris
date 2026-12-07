import { emptyBoard, fits, landingY, lockAndClear, WIDTH, type Board } from './board.ts';
import { gravityFor, levelFor, MODES, type Mode } from './modes.ts';
import { cellsOf, kicksFor, nextRotation, type Kind, type Piece, type Turn } from './pieces.ts';
import { Bag } from './random.ts';
import { EMPTY_CHAIN, HARD_DROP_POINTS, scoreClear, SOFT_DROP_POINTS } from './scoring.ts';

export type Action = 'left' | 'right' | 'soft' | 'hard' | 'cw' | 'ccw' | 'hold';
export type Status = 'ready' | 'playing' | 'paused' | 'finished' | 'over';
export interface RunStats {
  readonly score: number;
  readonly lines: number;
  readonly level: number;
  readonly elapsedMs: number;
  readonly pieces: number;
  readonly bestCombo: number;
  readonly fourLines: number;
  readonly relays: number;
}
export type GameEvent =
  | { type: 'move' | 'rotate' | 'soft' | 'hold' | 'lock' | 'start' | 'finish' | 'over' }
  | { type: 'drop'; distance: number }
  | { type: 'level'; level: number }
  | {
      type: 'clear';
      rows: readonly number[];
      points: number;
      combo: number;
      relay: boolean;
      backToBack: boolean;
    };

export const LOCK_DELAY = 475;
export const LOCK_RESETS = 8;
const EPSILON = 0.000001;

export class Game {
  readonly mode: Mode;
  readonly seed: number;
  private bag: Bag;
  private locked: Board;
  private falling: Piece | null = null;
  private held: Kind | null = null;
  private holdUsed = false;
  private phase: Status = 'ready';
  private run: RunStats = {
    score: 0,
    lines: 0,
    level: 1,
    elapsedMs: 0,
    pieces: 0,
    bestCombo: 0,
    fourLines: 0,
    relays: 0,
  };
  private chain = EMPTY_CHAIN;
  private gravityMs = 0;
  private lockMs = 0;
  private lockResets = 0;
  private pending: GameEvent[] = [];
  private revision = 0;

  constructor(mode: Mode, seed: number, initialBoard: Board = emptyBoard()) {
    this.mode = mode;
    this.seed = seed >>> 0;
    this.bag = new Bag(this.seed);
    this.locked = initialBoard.map((row) => [...row]);
  }

  get version() {
    return this.revision;
  }
  get board() {
    return this.locked;
  }
  get piece() {
    return this.falling;
  }
  get hold() {
    return this.held;
  }
  get canHold() {
    return !this.holdUsed;
  }
  get status() {
    return this.phase;
  }
  get stats() {
    return this.run;
  }
  get combo() {
    return this.chain.combo;
  }
  get next(): readonly Kind[] {
    return this.bag.peek(3);
  }
  get ghostY() {
    return this.falling ? landingY(this.locked, this.falling) : null;
  }

  drainEvents(): GameEvent[] {
    const events = this.pending;
    this.pending = [];
    return events;
  }

  start(): void {
    if (this.phase !== 'ready') return;
    this.phase = 'playing';
    this.pending.push({ type: 'start' });
    this.spawn(this.bag.next());
    this.revision++;
  }

  pause(): void {
    if (this.phase === 'playing') this.phase = 'paused';
  }

  resume(): void {
    if (this.phase === 'paused') this.phase = 'playing';
  }

  act(action: Action): boolean {
    const piece = this.falling;
    if (this.phase !== 'playing' || !piece) return false;

    switch (action) {
      case 'left':
      case 'right':
        return this.reposition({ ...piece, x: piece.x + (action === 'left' ? -1 : 1) }, 'move');
      case 'cw':
      case 'ccw':
        return this.rotate(piece, action === 'cw' ? 1 : -1);
      case 'soft':
        if (!this.stepDown()) return false;
        this.gravityMs = 0;
        this.addScore(SOFT_DROP_POINTS);
        this.pending.push({ type: 'soft' });
        return true;
      case 'hard': {
        const y = landingY(this.locked, piece);
        const distance = y - piece.y;
        this.falling = { ...piece, y };
        this.addScore(distance * HARD_DROP_POINTS);
        this.pending.push({ type: 'drop', distance });
        this.lock();
        return true;
      }
      case 'hold': {
        if (this.holdUsed) return false;
        const next = this.held ?? this.bag.next();
        this.held = piece.kind;
        this.holdUsed = true;
        this.pending.push({ type: 'hold' });
        this.spawn(next);
        this.revision++;
        return true;
      }
    }
  }

  advance(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) return;
    let remaining = deltaMs;

    while (remaining > EPSILON && this.phase === 'playing' && this.falling) {
      const grounded = this.isGrounded();
      const gravity = gravityFor(this.mode, this.run.level);
      const untilGravity = grounded ? Infinity : gravity - this.gravityMs;
      const untilLock = grounded ? Math.max(0, LOCK_DELAY - this.lockMs) : Infinity;
      const duration = MODES[this.mode].duration;
      const untilEnd = duration ? duration - this.run.elapsedMs : Infinity;
      const step = Math.min(remaining, untilGravity, untilLock, untilEnd);

      remaining -= step;
      this.run = { ...this.run, elapsedMs: this.run.elapsedMs + step };
      if (grounded) this.lockMs += step;
      else this.gravityMs += step;

      if (step >= untilEnd) {
        this.run = { ...this.run, elapsedMs: duration };
        this.finish('finished');
      } else if (step >= untilLock) {
        this.lock();
      } else if (step >= untilGravity) {
        this.gravityMs = 0;
        this.stepDown();
      }
    }
  }

  private spawn(kind: Kind): void {
    const cells = cellsOf(kind);
    const width = Math.max(...cells.map(([x]) => x)) + 1;
    const piece = { kind, x: Math.floor((WIDTH - width) / 2), y: 0, rotation: 0 };
    this.gravityMs = 0;
    this.lockMs = 0;
    this.lockResets = 0;
    if (fits(this.locked, piece)) this.falling = piece;
    else this.finish('over');
  }

  private rotate(piece: Piece, direction: Turn): boolean {
    if (piece.kind === 'O') return false;
    const rotation = nextRotation(piece.rotation, direction);
    return kicksFor(direction).some(([dx, dy]) =>
      this.reposition({ ...piece, rotation, x: piece.x + dx, y: piece.y + dy }, 'rotate'),
    );
  }

  private reposition(candidate: Piece, event: 'move' | 'rotate'): boolean {
    if (!fits(this.locked, candidate)) return false;
    if (this.isGrounded() && this.lockResets < LOCK_RESETS) {
      this.lockMs = 0;
      this.lockResets++;
    }
    this.falling = candidate;
    this.pending.push({ type: event });
    this.revision++;
    return true;
  }

  private isGrounded(): boolean {
    const piece = this.falling;
    return piece !== null && !fits(this.locked, { ...piece, y: piece.y + 1 });
  }

  private stepDown(): boolean {
    if (!this.falling || this.isGrounded()) return false;
    this.falling = { ...this.falling, y: this.falling.y + 1 };
    this.revision++;
    return true;
  }

  private addScore(points: number): void {
    this.run = { ...this.run, score: this.run.score + points };
  }

  private lock(): void {
    if (!this.falling) return;
    const { board, cleared } = lockAndClear(this.locked, this.falling);
    this.locked = board;
    const result = scoreClear(cleared.length, this.run.level, this.chain);
    this.chain = result.chain;
    const lines = this.run.lines + cleared.length;
    const level = levelFor(this.mode, lines);
    const levelChanged = level !== this.run.level;

    this.run = {
      ...this.run,
      score: this.run.score + result.points,
      lines,
      level,
      pieces: this.run.pieces + 1,
      bestCombo: Math.max(this.run.bestCombo, this.chain.combo),
      fourLines: this.run.fourLines + Number(cleared.length === 4),
      relays: this.run.relays + Number(result.relay),
    };
    this.pending.push({ type: 'lock' });
    if (cleared.length) {
      this.pending.push({
        type: 'clear',
        rows: cleared,
        points: result.points,
        combo: this.chain.combo,
        relay: result.relay,
        backToBack: result.backToBack,
      });
    }
    if (levelChanged) this.pending.push({ type: 'level', level });

    const goal = MODES[this.mode].goal;
    if (goal && lines >= goal) {
      this.finish('finished');
    } else {
      this.holdUsed = false;
      this.spawn(this.bag.next());
    }
    this.revision++;
  }

  private finish(status: 'over' | 'finished'): void {
    this.phase = status;
    this.falling = null;
    this.pending.push({ type: status === 'over' ? 'over' : 'finish' });
    this.revision++;
  }
}
