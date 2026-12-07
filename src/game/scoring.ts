export const CLEAR_POINTS = [0, 120, 350, 650, 1100] as const;
export const SOFT_DROP_POINTS = 1;
export const HARD_DROP_POINTS = 2;

export interface Chain {
  readonly combo: number;
  readonly backToBack: boolean;
  readonly previousClear: number;
}

export const EMPTY_CHAIN: Chain = { combo: 0, backToBack: false, previousClear: 0 };

export function scoreClear(lines: number, level: number, chain: Chain) {
  if (lines === 0) {
    return {
      points: 0,
      chain: { ...chain, combo: 0, previousClear: 0 },
      relay: false,
      backToBack: false,
    };
  }

  const combo = chain.combo + 1;
  const backToBack = lines === 4 && chain.backToBack;
  const relay = chain.previousClear > 0 && chain.previousClear !== lines;
  const base = CLEAR_POINTS[lines]!;
  const points = (base + (backToBack ? 550 : 0) + 40 * (combo - 1) + (relay ? 150 : 0)) * level;
  return {
    points,
    chain: { combo, backToBack: lines === 4, previousClear: lines },
    relay,
    backToBack,
  };
}
