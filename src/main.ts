import './style.css';
import { Game, type GameEvent, type Status } from './game/engine.ts';
import { MODE_IDS, MODES, type Mode } from './game/modes.ts';
import { ArcadeAudio } from './platform/audio.ts';
import {
  ALLOWED_KEY,
  COMMAND_NAMES,
  COMMANDS,
  DEFAULT_BINDINGS,
  GamepadInput,
  RepeatInput,
  keyLabel,
  type Command,
} from './platform/input.ts';
import {
  DEFAULT_SETTINGS,
  THEMES,
  loadSave,
  recordRun,
  writeSave,
  type RecordBook,
} from './platform/storage.ts';
import { Renderer, type ClearEffect } from './renderer.ts';

const element = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;
const text = (node: HTMLElement, value: string): void => {
  if (node.textContent !== value) node.textContent = value;
};
const pad = (value: number) => String(value).padStart(2, '0');
const number = new Intl.NumberFormat();

function clock(ms: number, precise = false, countdown = false): string {
  const seconds = Math.max(0, countdown ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
  const base = `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
  return precise ? `${base}.${pad(Math.floor(ms / 10) % 100)}` : base;
}

function seed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

const save = loadSave();
const settings = save.settings;
const root = document.documentElement;
const media = matchMedia('(prefers-reduced-motion: reduce)');
const settingsDialog = element<HTMLDialogElement>('settings-dialog');
const recordsDialog = element<HTMLDialogElement>('records-dialog');
const board = element<HTMLCanvasElement>('board');
const cabinet = document.querySelector<HTMLElement>('.cabinet')!;
const pause = element<HTMLButtonElement>('pause');
const restart = element<HTMLButtonElement>('restart');
const cover = element('cover');
const coverAction = element<HTMLButtonElement>('cover-action');
const coverTitle = element('cover-title');
const coverCopy = element('cover-copy');
const coverMode = element('cover-mode');
const coverActionLabel = element('cover-action-label');
const announce = element<HTMLOutputElement>('announcer');
const feedback = element('feedback');
const deck = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-action]'));
const audio = new ArcadeAudio();
const renderer = new Renderer(
  board,
  ['hold-piece', 'next-0', 'next-1', 'next-2'].map(element<HTMLCanvasElement>),
);
const input = new RepeatInput(() => settings.timing, command);
const gamepad = new GamepadInput(input);
const modeButtons = new Map<Mode, HTMLButtonElement>();
const bindingButtons = new Map<Command, HTMLButtonElement>();
const hud = {
  score: element('score'),
  level: element('level'),
  lines: element('lines'),
  clock: element('clock'),
  clockLabel: element('clock-label'),
  combo: element('combo'),
};
const records = {
  label: element('record-label'),
  value: element('record-value'),
  lines: element('record-lines'),
  combo: element('record-combo'),
  runs: element('record-runs'),
};

let game = new Game('classic', seed());
let savedRun = false;
let clearEffect: ClearEffect | null = null;
let feedbackUntil = 0;
let lastFrame = performance.now();
let frame = 0;
let previousStatus: Status | undefined;
let previousMode: Mode | undefined;
let previousClock = '';
let capture: Command | null = null;
let focusedDialog: HTMLDialogElement | null = null;

const icons: Record<Mode, string> = { classic: '▦', sprint: '»', ultra: 'ϟ', zen: '≈' };

for (const mode of MODE_IDS) {
  const button = document.createElement('button');
  button.className = 'mode-button';
  button.type = 'button';
  button.dataset.mode = mode;
  button.innerHTML = `<span class="mode-icon" aria-hidden="true">${icons[mode]}</span><span><span class="mode-name">${MODES[mode].name}</span><span class="mode-summary">${MODES[mode].summary}</span></span><span class="mode-arrow" aria-hidden="true">›</span>`;
  button.addEventListener('click', () => {
    if (mode !== game.mode) {
      newGame(mode, false);
      announce.value = `${MODES[mode].name} selected. ${MODES[mode].description}`;
    }
  });
  modeButtons.set(mode, button);
  element('mode-list').append(button);
}

function resetInput(): void {
  input.clear();
  gamepad.reset();
  for (const button of deck) button.classList.remove('active');
}

function clearFeedback(): void {
  clearEffect = null;
  feedbackUntil = 0;
  feedback.hidden = true;
}

function newGame(mode: Mode, start: boolean): void {
  const now = performance.now();
  advanceTo(now);
  if (game.status === 'over' || game.status === 'finished') flush(now);
  audio.unlock();
  resetInput();
  clearFeedback();
  game = new Game(mode, seed());
  savedRun = false;
  previousStatus = undefined;
  previousClock = '';
  lastFrame = performance.now();
  if (start) game.start();
  flush(lastFrame);
  if (start && game.status === 'playing') board.focus({ preventScroll: true });
}

function command(action: Command): void {
  if (action === 'pause') {
    togglePause();
    return;
  }
  if (game.status === 'playing') game.act(action);
}

function pauseRun(focus = false): void {
  if (game.status !== 'playing') return;
  game.pause();
  resetInput();
  clearFeedback();
  audio.tick(false);
  flush(performance.now());
  if (focus) coverAction.focus({ preventScroll: true });
}

function togglePause(): void {
  if (game.status === 'playing') {
    pauseRun(true);
  } else if (game.status === 'paused' && !focusedDialog) {
    resetInput();
    audio.unlock();
    game.resume();
    lastFrame = performance.now();
    flush(lastFrame);
    board.focus({ preventScroll: true });
  }
}

function persist(): void {
  element('storage-status').hidden = writeSave(save);
}

function finishRun(): void {
  if (savedRun) return;
  savedRun = true;
  const { mode, stats, status } = game;
  save.records[mode] = recordRun(save.records[mode], mode, stats, status === 'finished');
  persist();
  renderRecords();
}

function renderRecords(): void {
  const record = save.records[game.mode];
  text(records.label, game.mode === 'sprint' ? 'Fastest clear' : 'High score');
  text(
    records.value,
    game.mode === 'sprint'
      ? record.fastestFinishMs
        ? clock(record.fastestFinishMs, true)
        : '—'
      : record.games
        ? number.format(record.highScore)
        : '—',
  );
  text(records.lines, record.games ? number.format(record.mostLines) : '—');
  text(records.combo, record.games ? number.format(record.bestCombo) : '—');
  text(records.runs, number.format(record.games));
}

function renderCover(): void {
  const { mode, status, stats } = game;
  const rules = MODES[mode];
  const statusText: Record<Status, string> = {
    ready: 'STANDBY',
    playing: 'LIVE',
    paused: 'PAUSED',
    over: 'OVERFLOW',
    finished: 'COMPLETE',
  };
  cabinet.dataset.status = status;
  text(element('cabinet-state'), statusText[status]);
  cover.hidden = status === 'playing';
  pause.disabled = status !== 'playing' && status !== 'paused';
  restart.disabled = status === 'ready';
  text(element('pause-label'), status === 'paused' ? 'Resume' : 'Pause');
  for (const button of deck) button.disabled = status !== 'playing';

  if (cover.hidden) {
    announce.value = previousStatus === 'paused' ? 'Run resumed.' : `${rules.name} started.`;
    return;
  }
  text(coverMode, `${rules.name} mode`);
  const summary = `${number.format(stats.score)} points · ${stats.lines} lines`;
  const title =
    status === 'ready'
      ? 'Ready to play?'
      : status === 'paused'
        ? 'Paused'
        : status === 'over'
          ? 'Stack overflow'
          : mode === 'sprint'
            ? 'Sprint complete'
            : 'Time’s up';
  text(coverTitle, title);
  text(
    coverCopy,
    status === 'ready'
      ? rules.description
      : status === 'paused'
        ? 'Resume when you’re ready.'
        : mode === 'sprint' && status === 'finished'
          ? `${clock(stats.elapsedMs, true)} · ${summary}`
          : summary,
  );
  text(
    coverActionLabel,
    status === 'ready' ? `Play ${rules.name}` : status === 'paused' ? 'Resume game' : 'Play again',
  );
  if (status !== 'ready') announce.value = `${title}. ${coverCopy.textContent}`;
}

function handleEvent(event: GameEvent, now: number): void {
  audio.play(event);
  if (event.type === 'finish' || event.type === 'over') {
    resetInput();
    finishRun();
  } else if (event.type === 'clear') {
    if (!settings.reducedMotion && !media.matches) clearEffect = { rows: event.rows, start: now };
    const names = ['Single', 'Double', 'Triple', 'Four-line clear'];
    const label = event.relay
      ? 'Relay'
      : event.backToBack
        ? 'Back-to-back'
        : names[event.rows.length - 1]!;
    text(
      feedback,
      `${label} +${number.format(event.points)}${event.combo > 1 ? ` · ×${event.combo}` : ''}`,
    );
    feedback.hidden = false;
    feedbackUntil = now + 1200;
    announce.value = `${label}. ${event.rows.length} rows cleared.`;
  } else if (event.type === 'level') {
    if (feedback.hidden) {
      text(feedback, `Level ${event.level}`);
      feedback.hidden = false;
      feedbackUntil = now + 1000;
    }
    announce.value = `${announce.value} Level ${event.level}.`.trim();
  }
}

function flush(now: number): void {
  const events = game.drainEvents();
  for (const event of events) handleEvent(event, now);
  const { status, mode, stats } = game;
  if (mode !== previousMode) {
    for (const [id, button] of modeButtons)
      button.setAttribute('aria-pressed', String(mode === id));
    text(hud.clockLabel, MODES[mode].duration ? 'Time left' : 'Time');
    renderRecords();
    previousMode = mode;
  }
  if (status !== previousStatus) {
    const endedOnBoard =
      (status === 'over' || status === 'finished') && document.activeElement === board;
    renderCover();
    if (endedOnBoard) coverAction.focus({ preventScroll: true });
    previousStatus = status;
  }

  const duration = MODES[mode].duration;
  const completedSprint = mode === 'sprint' && status === 'finished';
  const shownClock = clock(
    duration ? duration - stats.elapsedMs : stats.elapsedMs,
    completedSprint,
    duration > 0,
  );
  if (shownClock !== previousClock) {
    text(hud.clock, shownClock);
    previousClock = shownClock;
  }
  if (events.length || status === 'ready') {
    text(hud.score, number.format(stats.score));
    text(hud.level, String(stats.level));
    text(
      hud.lines,
      MODES[mode].goal ? `${stats.lines}/${MODES[mode].goal}` : number.format(stats.lines),
    );
    text(hud.combo, String(game.combo));
  }
  if (feedbackUntil && now >= feedbackUntil) {
    feedback.hidden = true;
    feedbackUntil = 0;
  }
}

function advanceTo(now: number): void {
  const delta = now - lastFrame;
  if (delta <= 0) return;
  lastFrame = now;
  if (game.status === 'playing') input.advance(delta, (step) => game.advance(step));
}

function render(now: number): void {
  advanceTo(now);
  if (!focusedDialog && document.hasFocus()) gamepad.poll();
  flush(now);
  for (const button of deck) {
    button.classList.toggle(
      'active',
      game.status === 'playing' && input.held(button.dataset.action as Command),
    );
  }
  renderer.draw(game, settings.theme, now, clearEffect);
  audio.tick(game.status === 'playing');
  frame = requestAnimationFrame(render);
}

function idle(): void {
  const now = performance.now();
  advanceTo(now);
  pauseRun();
  flush(now);
  resetInput();
}

window.addEventListener('blur', idle);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    idle();
    cancelAnimationFrame(frame);
    frame = 0;
  } else {
    lastFrame = performance.now();
    if (!frame) frame = requestAnimationFrame(render);
  }
});

function resolveKey(code: string): Command | undefined {
  const match = COMMANDS.find((action) => settings.bindings[action] === code);
  return match ?? (code === 'KeyX' && settings.bindings.cw === 'ArrowUp' ? 'cw' : undefined);
}

document.addEventListener('keydown', (event) => {
  if (focusedDialog || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
  const action = resolveKey(event.code);
  if (!action || (game.status !== 'playing' && !(action === 'pause' && game.status === 'paused')))
    return;
  if (
    (event.code === 'Space' || event.code === 'Enter') &&
    event.target instanceof Element &&
    event.target.closest('button, a')
  )
    return;
  event.preventDefault();
  if (event.repeat) return;
  advanceTo(performance.now());
  audio.unlock();
  input.press(`key:${event.code}`, action);
});
document.addEventListener('keyup', (event) => {
  advanceTo(performance.now());
  input.release(`key:${event.code}`);
});

element('allmighties-back').addEventListener('click', (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const storageStatus = element('storage-status');
  if (!storageStatus.hidden) persist();
  const warning = !storageStatus.hidden
    ? 'Your latest records or settings could not be saved. Return to AllMighties anyway?'
    : game.status === 'playing' || game.status === 'paused'
      ? 'Your current run will end. Return to AllMighties?'
      : undefined;
  if (warning && !window.confirm(warning)) event.preventDefault();
});

for (const button of deck) {
  const action = button.dataset.action as Command;
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || game.status !== 'playing') return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    advanceTo(performance.now());
    audio.unlock();
    input.press(`pointer:${event.pointerId}`, action);
  });
  const release = (event: PointerEvent) => {
    advanceTo(performance.now());
    input.release(`pointer:${event.pointerId}`);
  };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  button.addEventListener('contextmenu', (event) => event.preventDefault());
  button.addEventListener('click', (event) => {
    if (event.detail === 0 && game.status === 'playing') {
      advanceTo(performance.now());
      audio.unlock();
      command(action);
    }
  });
}

pause.addEventListener('click', () => {
  advanceTo(performance.now());
  togglePause();
});
restart.addEventListener('click', () => newGame(game.mode, true));
coverAction.addEventListener('click', () => {
  if (game.status === 'paused') togglePause();
  else if (game.status === 'ready' || game.status === 'over' || game.status === 'finished')
    newGame(game.mode, true);
});

const views = ['cabinet', 'focus'] as const;
for (const view of views) {
  element(`view-${view}`).addEventListener('click', () => {
    settings.view = view;
    applyPreferences();
    persist();
  });
}

function applyPreferences(): void {
  root.dataset.theme = settings.theme;
  root.dataset.view = settings.view;
  root.dataset.crt = String(settings.crt);
  root.dataset.motion = settings.reducedMotion ? 'reduce' : 'default';
  if (settings.reducedMotion) clearEffect = null;
  for (const view of views)
    element(`view-${view}`).setAttribute('aria-pressed', String(settings.view === view));
  audio.setVolumes(settings.sfx, settings.music);
}

let dialogTrigger: HTMLElement | null = null;
function openDialog(dialog: HTMLDialogElement): void {
  if (focusedDialog) return;
  advanceTo(performance.now());
  pauseRun();
  dialogTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  focusedDialog = dialog;
  dialog.showModal();
}

for (const dialog of [settingsDialog, recordsDialog]) {
  dialog.querySelector('button.close-dialog')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    focusedDialog = null;
    capture = null;
    renderBindings();
    dialogTrigger?.focus({ preventScroll: true });
    dialogTrigger = null;
  });
}

function settingsInput<T extends HTMLInputElement | HTMLSelectElement>(
  id: string,
  event: string,
  setup: (node: T) => void,
  change: (node: T) => void,
): void {
  const node = element<T>(id);
  setup(node);
  node.addEventListener(event, () => {
    change(node);
    applyPreferences();
    persist();
  });
}

settingsInput<HTMLSelectElement>(
  'theme',
  'change',
  (node) => {
    node.value = settings.theme;
  },
  (node) => {
    settings.theme = THEMES.find((theme) => theme === node.value) ?? DEFAULT_SETTINGS.theme;
  },
);
for (const [id, key] of [
  ['crt', 'crt'],
  ['motion', 'reducedMotion'],
] as const) {
  settingsInput<HTMLInputElement>(
    id,
    'change',
    (node) => {
      node.checked = settings[key];
    },
    (node) => {
      settings[key] = node.checked;
    },
  );
}
for (const id of ['sfx', 'music'] as const) {
  const show = () => text(element(`${id}-value`), String(settings[id]));
  settingsInput<HTMLInputElement>(
    id,
    'input',
    (node) => {
      node.value = String(settings[id]);
      show();
    },
    (node) => {
      settings[id] = Number(node.value);
      applyPreferences();
      audio.unlock();
      show();
    },
  );
}
for (const [id, key] of [
  ['delay', 'delay'],
  ['interval', 'interval'],
  ['soft-interval', 'softInterval'],
] as const) {
  settingsInput<HTMLSelectElement>(
    id,
    'change',
    (node) => {
      const value = String(settings.timing[key]);
      if (!Array.from(node.options).some((option) => option.value === value))
        node.add(new Option(`Custom · ${value} ms`, value));
      node.value = value;
    },
    (node) => {
      settings.timing = { ...settings.timing, [key]: Number(node.value) };
    },
  );
}

for (const action of COMMANDS) {
  const row = document.createElement('div');
  row.className = 'setting-row';
  const label = document.createElement('span');
  label.textContent = COMMAND_NAMES[action];
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', () => {
    capture = action;
    text(element('binding-status'), `Press a new key for ${COMMAND_NAMES[action].toLowerCase()}.`);
    renderBindings();
  });
  row.append(label, button);
  element('binding-list').append(row);
  bindingButtons.set(action, button);
}

function renderBindings(): void {
  for (const [action, button] of bindingButtons) {
    const key = keyLabel(settings.bindings[action]);
    text(button, capture === action ? 'Press a key…' : key);
    button.setAttribute('aria-label', `${COMMAND_NAMES[action]}, currently ${key}`);
  }
  const guide = element('keyboard-guide');
  guide.replaceChildren();
  const rows: [string, Command[]][] = [
    ['Move', ['left', 'right']],
    ['Soft drop', ['soft']],
    ['Rotate', ['ccw', 'cw']],
    ['Hard drop', ['hard']],
    ['Hold', ['hold']],
    ['Pause', ['pause']],
  ];
  for (const [name, actions] of rows) {
    const row = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = name;
    const keys = document.createElement('dd');
    const codes = actions.map((action) => settings.bindings[action]);
    if (
      actions.includes('cw') &&
      settings.bindings.cw === 'ArrowUp' &&
      !COMMANDS.some((action) => settings.bindings[action] === 'KeyX')
    )
      codes.push('KeyX');
    for (const code of codes) {
      const key = document.createElement('kbd');
      key.textContent = keyLabel(code);
      keys.append(key);
    }
    row.append(term, keys);
    guide.append(row);
  }
}

settingsDialog.addEventListener('keydown', (event) => {
  if (
    !capture ||
    event.repeat ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.isComposing
  )
    return;
  if (event.code === 'Tab') {
    capture = null;
    text(element('binding-status'), '');
    renderBindings();
    return;
  }
  if (!ALLOWED_KEY.test(event.code)) return;
  event.preventDefault();
  const assigned = COMMANDS.find(
    (action) => action !== capture && settings.bindings[action] === event.code,
  );
  if (assigned) {
    text(
      element('binding-status'),
      `${keyLabel(event.code)} is already assigned to ${COMMAND_NAMES[assigned].toLowerCase()}.`,
    );
    return;
  }
  settings.bindings[capture] = event.code;
  text(element('binding-status'), `${COMMAND_NAMES[capture]} set to ${keyLabel(event.code)}.`);
  capture = null;
  renderBindings();
  persist();
});

element('key-reset').addEventListener('click', () => {
  settings.bindings = { ...DEFAULT_BINDINGS };
  capture = null;
  text(element('binding-status'), 'Default keys restored.');
  renderBindings();
  persist();
});

element('settings-open').addEventListener('click', () => {
  capture = null;
  text(element('binding-status'), '');
  renderBindings();
  openDialog(settingsDialog);
});

const recordNames: Record<keyof RecordBook, string> = {
  highScore: 'High score',
  mostLines: 'Most lines',
  bestCombo: 'Best combo',
  longestRunMs: 'Longest run',
  fastestFinishMs: 'Fastest sprint',
  games: 'Runs played',
  wins: 'Goals reached',
  totalLines: 'Lines cleared',
  totalPieces: 'Pieces placed',
  totalTimeMs: 'Time played',
  fourLines: 'Four-line clears',
  relays: 'Relay bonuses',
};

element('records-open').addEventListener('click', () => {
  const record = save.records[game.mode];
  text(element('stats-mode'), MODES[game.mode].name);
  const list = element('full-records');
  list.replaceChildren();
  for (const key of Object.keys(recordNames) as (keyof RecordBook)[]) {
    if (key === 'fastestFinishMs' && game.mode !== 'sprint') continue;
    if (key === 'wins' && game.mode !== 'sprint' && game.mode !== 'ultra') continue;
    const row = document.createElement('div');
    const label = document.createElement('dt');
    const value = document.createElement('dd');
    const result = record[key];
    label.textContent = recordNames[key];
    value.textContent =
      result === null
        ? '—'
        : key.endsWith('Ms')
          ? clock(result, key === 'fastestFinishMs')
          : number.format(result);
    row.append(label, value);
    list.append(row);
  }
  openDialog(recordsDialog);
});

applyPreferences();
renderBindings();
flush(lastFrame);
frame = requestAnimationFrame(render);
