import type { Action } from '../game/engine.ts';

export type Command = Action | 'pause';
export const COMMANDS = ['left', 'right', 'soft', 'hard', 'cw', 'ccw', 'hold', 'pause'] as const;
export const COMMAND_NAMES: Record<Command, string> = {
  left: 'Move left',
  right: 'Move right',
  soft: 'Soft drop',
  hard: 'Hard drop',
  cw: 'Rotate clockwise',
  ccw: 'Rotate counterclockwise',
  hold: 'Hold piece',
  pause: 'Pause or resume',
};
export type Bindings = Record<Command, string>;
export const DEFAULT_BINDINGS: Bindings = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  soft: 'ArrowDown',
  hard: 'Space',
  cw: 'ArrowUp',
  ccw: 'KeyZ',
  hold: 'KeyC',
  pause: 'Escape',
};
export const ALLOWED_KEY =
  /^(Key[A-Z]|Digit[0-9]|Arrow(Left|Right|Up|Down)|Space|Escape|Enter|Backspace|Bracket(Left|Right)|Comma|Period|Slash|Semicolon|Quote|Minus|Equal)$/;

export function keyLabel(code: string): string {
  const special: Record<string, string> = {
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Escape: 'Esc',
    BracketLeft: '[',
    BracketRight: ']',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Semicolon: ';',
    Quote: "'",
    Minus: '−',
    Equal: '=',
  };
  return special[code] ?? code.replace(/^(Key|Digit)/, '');
}

export interface RepeatTiming {
  readonly delay: number;
  readonly interval: number;
  readonly softInterval: number;
}

type Repeated = 'left' | 'right' | 'soft';

export class RepeatInput {
  private pressed = new Map<string, Command>();
  private lateral: 'left' | 'right' | null = null;
  private nextLateral = 0;
  private nextSoft = 0;

  private readonly timing: () => RepeatTiming;
  private readonly fire: (action: Command) => void;

  constructor(timing: () => RepeatTiming, fire: (action: Command) => void) {
    this.timing = timing;
    this.fire = fire;
  }

  press(source: string, command: Command): void {
    if (this.pressed.has(source)) return;
    const hadCommand = [...this.pressed.values()].includes(command);
    this.pressed.set(source, command);
    if (hadCommand) return;
    this.fire(command);
    if (command === 'left' || command === 'right') {
      this.lateral = command;
      this.nextLateral = this.timing().delay;
    }
    if (command === 'soft') this.nextSoft = this.timing().softInterval;
  }

  release(source: string): void {
    const command = this.pressed.get(source);
    this.pressed.delete(source);
    const held = [...this.pressed.values()];
    if (command !== this.lateral || held.includes(command)) return;
    this.lateral = held.includes('left') ? 'left' : held.includes('right') ? 'right' : null;
    this.nextLateral = this.timing().delay;
  }

  held(command: Command): boolean {
    return [...this.pressed.values()].includes(command);
  }

  clear(): void {
    this.pressed.clear();
    this.lateral = null;
    this.nextLateral = 0;
    this.nextSoft = 0;
  }

  advance(delta: number, simulate: (time: number) => void): void {
    let remaining = delta;
    while (remaining > 0) {
      const side = this.lateral;
      const soft = this.held('soft');
      const untilSide = side ? this.nextLateral : Infinity;
      const untilSoft = soft ? this.nextSoft : Infinity;
      const step = Math.min(remaining, untilSide, untilSoft);

      simulate(step);
      remaining -= step;
      if (side && this.lateral === side) {
        this.nextLateral -= step;
        if (this.nextLateral <= 0) this.repeat(side);
      }
      if (soft && this.held('soft')) {
        this.nextSoft -= step;
        if (this.nextSoft <= 0) this.repeat('soft');
      }
    }
  }

  private repeat(command: Repeated): void {
    const timing = this.timing();
    if (command === 'soft') this.nextSoft = timing.softInterval;
    else this.nextLateral = timing.interval;
    this.fire(command);
  }
}

const PAD_BUTTONS: readonly [number, Command][] = [
  [14, 'left'],
  [15, 'right'],
  [13, 'soft'],
  [12, 'hard'],
  [0, 'cw'],
  [1, 'ccw'],
  [4, 'hold'],
  [9, 'pause'],
];

export class GamepadInput {
  private index: number | null = null;
  private neutral = false;
  private active = new Set<Command>();
  private unavailable = false;

  private readonly input: RepeatInput;

  constructor(input: RepeatInput) {
    this.input = input;
  }

  reset(): void {
    for (const command of this.active) this.input.release(`pad:${command}`);
    this.active.clear();
    this.neutral = false;
  }

  poll(): void {
    if (this.unavailable) return;
    let pad: Gamepad | null | undefined;
    try {
      const pads = navigator.getGamepads?.();
      if (pads) pad = Array.from(pads).find((candidate) => candidate?.mapping === 'standard');
    } catch {
      this.reset();
      this.unavailable = true;
      return;
    }
    if (!pad || pad.index !== this.index) {
      this.reset();
      this.index = pad?.index ?? null;
    }
    if (!pad) return;
    const pressed = new Set<Command>();
    for (const [button, command] of PAD_BUTTONS) {
      if (pad.buttons[button]?.pressed) pressed.add(command);
    }
    if ((pad.axes[0] ?? 0) < -0.55) pressed.add('left');
    if ((pad.axes[0] ?? 0) > 0.55) pressed.add('right');
    if ((pad.axes[1] ?? 0) > 0.55) pressed.add('soft');
    if (!this.neutral) {
      this.neutral = pressed.size === 0;
      return;
    }
    for (const command of this.active) {
      if (!pressed.has(command)) this.input.release(`pad:${command}`);
    }
    for (const command of pressed) {
      if (!this.active.has(command)) this.input.press(`pad:${command}`, command);
      if (!this.neutral) return; // Pause and resume clear the active input sources.
    }
    this.active = pressed;
  }
}
