import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_BINDINGS, RepeatInput } from '../../src/platform/input.ts';
import {
  decodeSave,
  loadSave,
  recordRun,
  STORAGE_KEY,
  writeSave,
} from '../../src/platform/storage.ts';

test('input repeats on configured deadlines independent of tick size', () => {
  const trace: string[] = [];
  let elapsed = 0;
  const input = new RepeatInput(
    () => ({ delay: 150, interval: 50, softInterval: 25 }),
    (action) => trace.push(`${action}:${elapsed}`),
  );
  input.press('key:left', 'left');
  input.press('key:left', 'left');
  input.press('touch:soft', 'soft');
  input.advance(200, (delta) => {
    elapsed += delta;
  });
  assert.deepEqual(trace, [
    'left:0',
    'soft:0',
    'soft:25',
    'soft:50',
    'soft:75',
    'soft:100',
    'soft:125',
    'left:150',
    'soft:150',
    'soft:175',
    'left:200',
    'soft:200',
  ]);
  input.clear();
  input.advance(1000, (delta) => {
    elapsed += delta;
  });
  assert.equal(trace.length, 12);
});

test('last pressed direction wins and releasing a source resumes the opposite direction', () => {
  const trace: string[] = [];
  const input = new RepeatInput(
    () => ({ delay: 150, interval: 50, softInterval: 25 }),
    (action) => trace.push(action),
  );
  input.press('key:left', 'left');
  input.press('touch:left', 'left');
  input.press('key:right', 'right');
  input.advance(150, () => {});
  input.release('key:right');
  input.release('key:left');
  input.advance(150, () => {});
  assert.deepEqual(trace, ['left', 'right', 'right', 'left']);
});

test('storage validates fields, isolates profiles, and tolerates invalid or inaccessible storage', () => {
  const defaults = decodeSave(null);
  assert.deepEqual(decodeSave('{broken'), defaults);
  assert.deepEqual(decodeSave('{"version":2}'), defaults);
  assert.deepEqual(
    loadSave(() => {
      throw new Error('blocked');
    }),
    defaults,
  );
  assert.equal(
    writeSave(defaults, () => {
      throw new Error('quota');
    }),
    false,
  );
  const decoded = decodeSave(
    JSON.stringify({
      version: 1,
      settings: {
        theme: 'invalid',
        sfx: 999,
        music: -1,
        timing: { interval: 0 },
        bindings: { left: 'ArrowRight' },
      },
      records: {
        zen: { highScore: 52, games: -2, fastestFinishMs: -8 },
        classic: { highScore: '18' },
      },
    }),
  );
  assert.equal(decoded.settings.theme, 'neon');
  assert.equal(decoded.settings.sfx, 100);
  assert.equal(decoded.settings.music, 0);
  assert.equal(decoded.settings.timing.interval, 20);
  assert.deepEqual(decoded.settings.bindings, DEFAULT_BINDINGS);
  assert.equal(decoded.records.zen.highScore, 52);
  assert.equal(decoded.records.zen.games, 0);
  assert.equal(decoded.records.zen.fastestFinishMs, null);
  assert.equal(decoded.records.classic.highScore, 0);
});

test('records persist per mode and fastest Sprint includes only finished runs', () => {
  const save = decodeSave(null);
  const stats = {
    lines: 30,
    score: 9800,
    level: 1,
    pieces: 105,
    elapsedMs: 83_509,
    bestCombo: 5,
    fourLines: 1,
    relays: 3,
  };
  let record = recordRun(save.records.sprint, 'sprint', stats, false);
  assert.equal(record.fastestFinishMs, null);
  record = recordRun(record, 'sprint', stats, true);
  record = recordRun(record, 'sprint', { ...stats, elapsedMs: 80_000, score: 8400 }, true);
  assert.equal(record.fastestFinishMs, 80_000);
  assert.equal(record.highScore, 9800);
  assert.equal(record.games, 3);
  assert.equal(record.wins, 2);
  assert.equal(record.totalPieces, 315);
  save.records.sprint = record;
  save.settings.theme = 'frost';
  save.settings.bindings.left = 'KeyA';
  const backing = new Map<string, string>();
  const access = () => ({
    setItem: (key: string, value: string) => {
      backing.set(key, value);
    },
    getItem: (key: string) => backing.get(key) ?? null,
  });
  assert.equal(writeSave(save, access), true);
  assert.ok(backing.has(STORAGE_KEY));
  assert.deepEqual(loadSave(access), save);
});
