import type { RunStats } from '../game/engine.ts';
import { MODE_IDS, type Mode } from '../game/modes.ts';
import {
  ALLOWED_KEY,
  COMMANDS,
  DEFAULT_BINDINGS,
  type Bindings,
  type RepeatTiming,
} from './input.ts';

export const STORAGE_KEY = 'fathom-circuit:v1';
export const THEMES = ['neon', 'frost', 'ember'] as const;
export type Theme = (typeof THEMES)[number];
export type View = 'cabinet' | 'focus';

export interface Settings {
  theme: Theme;
  view: View;
  reducedMotion: boolean;
  crt: boolean;
  sfx: number;
  music: number;
  bindings: Bindings;
  timing: RepeatTiming;
}

export interface RecordBook {
  highScore: number;
  mostLines: number;
  bestCombo: number;
  longestRunMs: number;
  fastestFinishMs: number | null;
  games: number;
  wins: number;
  totalLines: number;
  totalPieces: number;
  totalTimeMs: number;
  fourLines: number;
  relays: number;
}

export interface Save {
  version: 1;
  settings: Settings;
  records: Record<Mode, RecordBook>;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'neon',
  view: 'cabinet',
  reducedMotion: false,
  crt: true,
  sfx: 45,
  music: 0,
  bindings: DEFAULT_BINDINGS,
  timing: { delay: 155, interval: 45, softInterval: 35 },
};

function emptyRecord(): RecordBook {
  return {
    highScore: 0,
    mostLines: 0,
    bestCombo: 0,
    longestRunMs: 0,
    fastestFinishMs: null,
    games: 0,
    wins: 0,
    totalLines: 0,
    totalPieces: 0,
    totalTimeMs: 0,
    fourLines: 0,
    relays: 0,
  };
}

function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function int(value: unknown, fallback = 0, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;
}

function readRecord(value: unknown): RecordBook {
  const data = object(value);
  const record = emptyRecord();
  for (const key of Object.keys(record) as (keyof RecordBook)[]) {
    if (key !== 'fastestFinishMs') record[key] = int(data[key]);
  }
  record.fastestFinishMs = int(data.fastestFinishMs) || null;
  return record;
}

function readBindings(value: unknown): Bindings {
  const data = object(value);
  const bindings = { ...DEFAULT_BINDINGS };
  for (const command of COMMANDS) {
    const code = data[command];
    if (typeof code === 'string' && ALLOWED_KEY.test(code)) bindings[command] = code;
  }
  return new Set(Object.values(bindings)).size === COMMANDS.length
    ? bindings
    : { ...DEFAULT_BINDINGS };
}

export function decodeSave(raw: string | null): Save {
  let data: Record<string, unknown> = {};
  try {
    data = object(JSON.parse(raw ?? 'null'));
  } catch {
    // Malformed storage is treated as a fresh profile.
  }
  const supported = data.version === 1;
  const settings = supported ? object(data.settings) : {};
  const records = supported ? object(data.records) : {};
  const theme = THEMES.find((name) => name === settings.theme) ?? DEFAULT_SETTINGS.theme;
  const timing = object(settings.timing);
  const defaults = DEFAULT_SETTINGS.timing;
  return {
    version: 1,
    settings: {
      theme,
      view: settings.view === 'focus' ? 'focus' : 'cabinet',
      reducedMotion: settings.reducedMotion === true,
      crt: settings.crt !== false,
      sfx: int(settings.sfx, DEFAULT_SETTINGS.sfx, 0, 100),
      music: int(settings.music, DEFAULT_SETTINGS.music, 0, 100),
      bindings: readBindings(settings.bindings),
      timing: {
        delay: int(timing.delay, defaults.delay, 75, 300),
        interval: int(timing.interval, defaults.interval, 20, 100),
        softInterval: int(timing.softInterval, defaults.softInterval, 15, 100),
      },
    },
    records: Object.fromEntries(
      MODE_IDS.map((mode) => [mode, readRecord(records[mode])]),
    ) as Save['records'],
  };
}

type StorageAccess = () => Pick<Storage, 'getItem' | 'setItem'>;

export function loadSave(access: StorageAccess = () => localStorage): Save {
  try {
    return decodeSave(access().getItem(STORAGE_KEY));
  } catch {
    return decodeSave(null);
  }
}

export function writeSave(save: Save, access: StorageAccess = () => localStorage): boolean {
  try {
    access().setItem(STORAGE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function recordRun(
  record: RecordBook,
  mode: Mode,
  stats: RunStats,
  finished: boolean,
): RecordBook {
  const elapsed = Math.max(1, Math.round(stats.elapsedMs));
  const fastestFinishMs =
    mode === 'sprint' && finished
      ? Math.min(record.fastestFinishMs ?? Infinity, elapsed)
      : record.fastestFinishMs;
  const add = (left: number, right: number) => Math.min(Number.MAX_SAFE_INTEGER, left + right);
  return {
    highScore: Math.max(record.highScore, stats.score),
    mostLines: Math.max(record.mostLines, stats.lines),
    bestCombo: Math.max(record.bestCombo, stats.bestCombo),
    longestRunMs: Math.max(record.longestRunMs, elapsed),
    fastestFinishMs,
    games: add(record.games, 1),
    wins: add(record.wins, Number(finished)),
    totalLines: add(record.totalLines, stats.lines),
    totalPieces: add(record.totalPieces, stats.pieces),
    totalTimeMs: add(record.totalTimeMs, elapsed),
    fourLines: add(record.fourLines, stats.fourLines),
    relays: add(record.relays, stats.relays),
  };
}
