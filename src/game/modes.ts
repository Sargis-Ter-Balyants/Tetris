export const MODE_IDS = ['classic', 'sprint', 'ultra', 'zen'] as const;
export type Mode = (typeof MODE_IDS)[number];

interface ModeRules {
  name: string;
  summary: string;
  description: string;
  gravity: number;
  progressive: boolean;
  goal: number;
  duration: number;
}

export const MODES: Record<Mode, ModeRules> = {
  classic: {
    name: 'Classic',
    summary: 'Endless · rising speed',
    description: 'Clear rows and chase a high score as the circuit speeds up.',
    gravity: 850,
    progressive: true,
    goal: 0,
    duration: 0,
  },
  sprint: {
    name: 'Sprint',
    summary: '30 lines · fastest time',
    description: 'Clear 30 lines as fast as you can.',
    gravity: 750,
    progressive: false,
    goal: 30,
    duration: 0,
  },
  ultra: {
    name: 'Ultra',
    summary: '2:30 · score attack',
    description: 'Build the highest score you can in two and a half minutes.',
    gravity: 800,
    progressive: true,
    goal: 0,
    duration: 150_000,
  },
  zen: {
    name: 'Zen',
    summary: 'Steady speed · no clock limit',
    description: 'Find your rhythm at a steady speed with no time limit.',
    gravity: 1250,
    progressive: false,
    goal: 0,
    duration: 0,
  },
};

export function levelFor(mode: Mode, lines: number): number {
  return MODES[mode].progressive ? 1 + Math.floor(lines / 8) : 1;
}

export function gravityFor(mode: Mode, level: number): number {
  return Math.max(65, MODES[mode].gravity * 0.84 ** (level - 1));
}
