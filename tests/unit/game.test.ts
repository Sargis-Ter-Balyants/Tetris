import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyBoard, fits, HEIGHT, landingY, lockAndClear, WIDTH } from '../../src/game/board.ts';
import { Game, LOCK_DELAY, LOCK_RESETS, type Action } from '../../src/game/engine.ts';
import { gravityFor, levelFor, MODES } from '../../src/game/modes.ts';
import { cellsOf, PIECES } from '../../src/game/pieces.ts';
import { Bag } from '../../src/game/random.ts';
import { EMPTY_CHAIN, scoreClear } from '../../src/game/scoring.ts';
import { planDrop } from '../route.ts';

function untilBlocked(game: Game, action: Action): void {
  let moved = game.act(action);
  while (moved) moved = game.act(action);
}

test('all seven shapes contain four unique cells through four rotations', () => {
  for (const kind of PIECES) {
    for (let rotation = 0; rotation < 4; rotation++) {
      const cells = cellsOf(kind, rotation);
      assert.equal(cells.length, 4);
      assert.equal(new Set(cells.map(String)).size, 4);
    }
  }
  assert.equal(new Set(PIECES.map((kind) => cellsOf(kind).map(String).join(';'))).size, 7);
});

test('seeded bags are permutations, preview is stable and does not consume pieces', () => {
  const bag = new Bag(0);
  const same = new Bag(0);
  const other = new Bag(37);
  assert.deepEqual(bag.peek(12), same.peek(12));
  assert.notDeepEqual(bag.peek(28), other.peek(28));
  assert.deepEqual(bag.peek(3), same.peek(3));
  for (let i = 0; i < 600; i++) {
    const draw = Array.from({ length: 7 }, () => bag.next());
    assert.deepEqual(
      draw,
      Array.from({ length: 7 }, () => same.next()),
    );
    assert.deepEqual(draw.toSorted(), [...PIECES].sort());
  }
});

test('board bounds, fixed blocks, and ghost landing share collision rules', () => {
  const board = emptyBoard();
  board[HEIGHT - 3]![5] = 'T';
  const square = { kind: 'O', x: 4, y: 0, rotation: 0 } as const;
  assert.equal(fits(board, square), true);
  for (const candidate of [
    { ...square, x: -1 },
    { ...square, x: WIDTH - 1 },
    { ...square, y: HEIGHT - 1 },
    { ...square, y: -1 },
    { ...square, y: HEIGHT - 4 },
  ])
    assert.equal(fits(board, candidate), false);
  assert.equal(landingY(board, square), HEIGHT - 5);
});

test('four orientation states return to spawn orientation and rotate both ways', () => {
  const game = new Game('classic', 4);
  game.start();
  const initial = game.piece;
  for (let turn = 1; turn <= 4; turn++) {
    assert.equal(game.act('cw'), true);
    assert.equal(game.piece?.rotation, turn % 4);
  }
  assert.deepEqual(game.piece, initial);
  assert.equal(game.act('ccw'), true);
  assert.equal(game.piece?.rotation, 3);
  assert.equal(game.act('cw'), true);
  assert.deepEqual(game.piece, initial);
});

test('rotation kicks clear either wall and raise a floor-bound piece', () => {
  const left = new Game('classic', 4);
  left.start();
  left.act('cw');
  untilBlocked(left, 'left');
  assert.equal(left.piece?.x, -1);
  assert.equal(left.act('ccw'), true);
  assert.equal(left.piece?.x, 0);

  const right = new Game('classic', 4);
  right.start();
  right.act('ccw');
  untilBlocked(right, 'right');
  assert.equal(right.piece?.x, WIDTH - 2);
  assert.equal(right.act('cw'), true);
  assert.equal(right.piece?.x, WIDTH - 3);

  const floor = new Game('classic', 4);
  floor.start();
  untilBlocked(floor, 'soft');
  const y = floor.piece!.y;
  assert.equal(floor.act('cw'), true);
  assert.equal(floor.piece?.y, y - 1);
  assert.equal(fits(floor.board, floor.piece!), true);
});

test('a crowded rotation leaves position and orientation unchanged', () => {
  const board = emptyBoard();
  board[2]!.fill('S');
  const game = new Game('classic', 4, board);
  game.start();
  const before = game.piece;
  assert.equal(game.act('cw'), false);
  assert.equal(game.act('ccw'), false);
  assert.deepEqual(game.piece, before);
});

test('line clears are simultaneous and preserve the order of surviving rows', () => {
  const board = emptyBoard();
  for (const y of [HEIGHT - 4, HEIGHT - 2, HEIGHT - 1]) {
    board[y]!.fill('J');
    board[y]![5] = null;
  }
  board[HEIGHT - 3]![0] = 'O';
  const result = lockAndClear(board, { kind: 'I', rotation: 1, x: 3, y: HEIGHT - 4 });
  assert.deepEqual(result.cleared, [HEIGHT - 4, HEIGHT - 2, HEIGHT - 1]);
  assert.equal(result.board.length, HEIGHT);
  assert.equal(result.board[HEIGHT - 1]![0], 'O');
  assert.equal(result.board[HEIGHT - 1]![5], 'I');
  assert.equal(board[HEIGHT - 4]![5], null);
});

test('move and soft-drop scoring respect collisions; hard drop locks at the ghost', () => {
  const game = new Game('classic', 1);
  game.start();
  untilBlocked(game, 'right');
  assert.equal(game.piece?.x, WIDTH - 2);
  assert.equal(game.act('right'), false);
  assert.equal(game.act('soft'), true);
  assert.equal(game.stats.score, 1);
  const landing = game.ghostY!;
  const y = game.piece!.y;
  const next = game.next[0];
  assert.equal(game.act('hard'), true);
  assert.equal(game.stats.score, 1 + 2 * (landing - y));
  assert.equal(game.stats.pieces, 1);
  assert.equal(game.board[landing]![WIDTH - 1], 'O');
  assert.equal(game.piece?.kind, next);
});

test('lock delay starts on contact and grounded resets are capped', () => {
  const game = new Game('classic', 1);
  game.start();
  untilBlocked(game, 'soft');
  for (let i = 0; i < LOCK_RESETS; i++) {
    game.advance(LOCK_DELAY - 1);
    assert.equal(game.act(i % 2 ? 'right' : 'left'), true);
  }
  game.advance(LOCK_DELAY - 1);
  game.act('right');
  game.advance(1);
  assert.equal(game.stats.pieces, 1);
});

test('hold works once per piece, resets spawn and avoids consuming queue on a swap', () => {
  const game = new Game('classic', 4);
  game.start();
  const first = game.piece!.kind;
  const next = game.next[0];
  game.act('cw');
  assert.equal(game.act('hold'), true);
  assert.equal(game.hold, first);
  assert.equal(game.piece?.kind, next);
  assert.equal(game.act('hold'), false);
  game.act('hard');
  const queue = game.next;
  assert.equal(game.act('hold'), true);
  assert.equal(game.piece?.kind, first);
  assert.equal(game.piece?.rotation, 0);
  assert.equal(game.piece?.y, 0);
  assert.deepEqual(game.next, queue);
});

test('blocked spawn ends gameplay exactly once', () => {
  const game = new Game(
    'classic',
    4,
    emptyBoard().map((row, i) => (i === 0 ? row.fill('Z') : row)),
  );
  game.start();
  game.advance(2000);
  assert.equal(game.status, 'over');
  assert.equal(game.piece, null);
  assert.equal(game.act('hold'), false);
  assert.equal(game.drainEvents().filter((event) => event.type === 'over').length, 1);
});

test('all clear values, level multiplier, combo, relay, and back-to-back are applied', () => {
  assert.deepEqual(
    [1, 2, 3, 4].map((n) => scoreClear(n, 1, EMPTY_CHAIN).points),
    [120, 350, 650, 1100],
  );
  const single = scoreClear(1, 1, EMPTY_CHAIN);
  assert.deepEqual(scoreClear(2, 2, single.chain), {
    points: 1080,
    chain: { combo: 2, backToBack: false, previousClear: 2 },
    relay: true,
    backToBack: false,
  });
  const quad = scoreClear(4, 1, EMPTY_CHAIN);
  assert.equal(scoreClear(4, 1, quad.chain).points, 1690);
  const miss = scoreClear(0, 1, quad.chain);
  assert.equal(scoreClear(4, 1, miss.chain).points, 1650);
  assert.equal(scoreClear(4, 1, scoreClear(3, 1, quad.chain).chain).backToBack, false);
});

test('Classic and Ultra increase gravity every eight lines; Sprint and Zen stay fixed', () => {
  assert.equal(levelFor('classic', 7), 1);
  assert.equal(levelFor('classic', 8), 2);
  assert.equal(levelFor('ultra', 16), 3);
  assert.equal(levelFor('zen', 80), 1);
  assert.equal(levelFor('sprint', 80), 1);
  assert.ok(gravityFor('classic', 2) < gravityFor('classic', 1));
  assert.equal(gravityFor('classic', 90), 65);
});

test('pause freezes the board and Ultra time, resume advances the deadline, and a new run resets all state', () => {
  const game = new Game('ultra', 1);
  game.start();
  game.act('hold');
  game.act('soft');
  game.advance(200);
  game.pause();
  const savedStats = game.stats;
  const savedPiece = game.piece;
  game.advance(5000);
  assert.equal(game.act('hard'), false);
  assert.deepEqual(game.stats, savedStats);
  assert.deepEqual(game.piece, savedPiece);
  game.resume();
  game.advance(799);
  assert.equal(game.stats.elapsedMs, 999);
  const reset = new Game('ultra', 1);
  assert.equal(reset.status, 'ready');
  assert.equal(reset.stats.score, 0);
  assert.equal(reset.hold, null);
  assert.deepEqual(reset.board, emptyBoard());
});

test('Ultra ends at its exact deadline and ignores subsequent input', () => {
  const game = new Game('ultra', 4);
  game.start();
  for (let i = 0; i < 149; i++) {
    for (const action of planDrop(game)) game.act(action);
    game.advance(1000);
  }
  game.advance(999);
  assert.equal(game.status, 'playing');
  game.advance(2);
  assert.equal(game.stats.elapsedMs, MODES.ultra.duration);
  assert.equal(game.status, 'finished');
  assert.equal(game.act('hard'), false);
});

test('Sprint completes through normal clears and Classic emits level changes on the same route', () => {
  const sprint = new Game('sprint', 4);
  const classic = new Game('classic', 4);
  for (const game of [sprint, classic]) {
    game.start();
    for (let i = 0; i < 180 && game.status === 'playing' && game.stats.lines < 30; i++) {
      for (const action of planDrop(game)) game.act(action);
      game.advance(120);
    }
  }
  assert.equal(sprint.status, 'finished');
  assert.ok(sprint.stats.lines >= 30);
  assert.equal(sprint.stats.level, 1);
  assert.ok(sprint.drainEvents().some((event) => event.type === 'finish'));
  assert.equal(classic.status, 'playing');
  assert.ok(classic.stats.level >= 4);
  assert.ok(classic.drainEvents().some((event) => event.type === 'level'));
});

test('seeded replay yields the same state under different tick subdivisions', () => {
  const actions: Action[] = ['ccw', 'left', 'left', 'hard', 'hold', 'right', 'cw', 'soft', 'hard'];
  function play(steps: number) {
    const game = new Game('classic', 11);
    game.start();
    for (let i = 0; i < 150 && game.status === 'playing'; i++) {
      game.act(actions[i % actions.length]!);
      for (let step = 0; step < steps; step++) game.advance(380 / steps);
    }
    return {
      board: game.board,
      stats: game.stats,
      next: game.next,
      status: game.status,
      events: game.drainEvents(),
    };
  }
  assert.deepEqual(play(1), play(4));
});
