import { fits, HEIGHT, landingY, lockAndClear, WIDTH, type Board } from '../src/game/board.ts';
import type { Action, Game } from '../src/game/engine.ts';
import { kicksFor, nextRotation, type Piece } from '../src/game/pieces.ts';

function grade(board: Board, cleared: number): number {
  let sum = 0;
  let roughness = 0;
  let holes = 0;
  let peak = 0;
  let last = 0;
  for (let x = 0; x < WIDTH; x++) {
    let height = 0;
    for (let y = 0; y < HEIGHT; y++) {
      if (board[y]![x] !== null) {
        if (!height) height = HEIGHT - y;
      } else if (height) holes++;
    }
    if (x) roughness += Math.abs(last - height);
    last = height;
    peak = Math.max(peak, height);
    sum += height;
  }
  return 2.4 * cleared - 0.51 * sum - 0.25 * roughness - 1.2 * holes - 0.33 * peak;
}

function scorePlacement(board: Board, piece: Piece): number {
  const result = lockAndClear(board, { ...piece, y: landingY(board, piece) });
  return grade(result.board, result.cleared.length);
}

export function planDrop(game: Game): Action[] {
  const spawn = game.piece;
  if (!spawn) return [];
  let best = -Infinity;
  let result: Action[] = ['hard'];
  let turned = spawn;
  for (let turns = 0; turns < (spawn.kind === 'O' ? 1 : 4); turns++) {
    for (let x = -3; x < WIDTH; x++) {
      const distance = x - turned.x;
      const direction = distance < 0 ? -1 : 1;
      const side = direction < 0 ? 'left' : 'right';
      const steps = Array.from(
        { length: Math.abs(distance) },
        (_, index) => turned.x + (index + 1) * direction,
      );
      if (!steps.every((step) => fits(game.board, { ...turned, x: step }))) continue;
      const grade = scorePlacement(game.board, { ...turned, x });
      if (grade <= best) continue;
      best = grade;
      result = [...Array<Action>(turns).fill('cw'), ...steps.map(() => side), 'hard'];
    }
    const rotation = nextRotation(turned.rotation, 1);
    const next = kicksFor(1)
      .map(([dx, dy]) => ({ ...turned, x: turned.x + dx, y: turned.y + dy, rotation }))
      .find((candidate) => fits(game.board, candidate));
    if (!next) break;
    turned = next;
  }
  return result;
}
