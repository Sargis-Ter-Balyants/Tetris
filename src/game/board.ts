import { cellsOf, type Kind, type Piece } from './pieces.ts';

export const WIDTH = 12;
export const HEIGHT = 22;
export type Cell = Kind | null;
export type Board = readonly (readonly Cell[])[];

function emptyRow(): Cell[] {
  return Array<Cell>(WIDTH).fill(null);
}

export function emptyBoard(): Cell[][] {
  return Array.from({ length: HEIGHT }, emptyRow);
}

export function fits(board: Board, piece: Piece): boolean {
  return cellsOf(piece.kind, piece.rotation).every(([dx, dy]) => {
    const x = piece.x + dx;
    const y = piece.y + dy;
    return x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT && board[y]![x] === null;
  });
}

export function landingY(board: Board, piece: Piece): number {
  let y = piece.y;
  while (fits(board, { ...piece, y: y + 1 })) y++;
  return y;
}

export function lockAndClear(board: Board, piece: Piece): { board: Board; cleared: number[] } {
  const next = board.map((row) => [...row]);
  for (const [dx, dy] of cellsOf(piece.kind, piece.rotation)) {
    next[piece.y + dy]![piece.x + dx] = piece.kind;
  }

  const cleared: number[] = [];
  const remaining = next.filter((row, y) => {
    const full = row.every((cell) => cell !== null);
    if (full) cleared.push(y);
    return !full;
  });

  return { board: [...Array.from({ length: cleared.length }, emptyRow), ...remaining], cleared };
}
