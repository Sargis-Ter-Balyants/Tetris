export const PIECES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'] as const;
export type Kind = (typeof PIECES)[number];
export type Point = readonly [x: number, y: number];
export type Turn = -1 | 1;

export interface Piece {
  readonly kind: Kind;
  readonly rotation: number;
  readonly x: number;
  readonly y: number;
}

const shapes: Record<Kind, readonly string[]> = {
  I: ['....', '####', '....', '....'],
  O: ['##', '##'],
  T: ['.#.', '###', '...'],
  S: ['.##', '##.', '...'],
  Z: ['##.', '.##', '...'],
  J: ['#..', '###', '...'],
  L: ['..#', '###', '...'],
};

const rotations = new Map<Kind, readonly (readonly Point[])[]>(
  PIECES.map((kind) => {
    const rows = shapes[kind];
    let cells: Point[] = rows.flatMap((row, y) =>
      [...row].flatMap((value, x) => (value === '#' ? [[x, y] as const] : [])),
    );
    const states = Array.from({ length: 4 }, () => {
      const previous = cells;
      cells = cells.map(([x, y]) => [rows.length - 1 - y, x]);
      return previous;
    });
    return [kind, states];
  }),
);

export function cellsOf(kind: Kind, rotation = 0): readonly Point[] {
  return rotations.get(kind)![rotation]!;
}

export function nextRotation(rotation: number, direction: Turn): number {
  return (rotation + direction + 4) % 4;
}

const rightKicks: readonly Point[] = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [-2, 0],
  [2, 0],
  [0, -1],
  [-1, -1],
  [1, -1],
  [0, -2],
];
const leftKicks: readonly Point[] = rightKicks.map(([x, y]) => [-x, y]);

export function kicksFor(direction: Turn): readonly Point[] {
  return direction === 1 ? rightKicks : leftKicks;
}
