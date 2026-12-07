import type { GameEvent } from '../game/engine.ts';

const MELODY = [45, 52, 57, 52, 43, 50, 55, 50, 48, 55, 60, 55, 47, 54, 59, 54];
const BEAT = 0.3;
const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export class ArcadeAudio {
  private context: AudioContext | null = null;
  private sfx: GainNode | null = null;
  private music: GainNode | null = null;
  private beat = 0;
  private nextNote = 0;
  private musicOn = false;
  private volumes = { sfx: 0, music: 0 };

  unlock(): void {
    if (!this.volumes.sfx && !this.volumes.music) return;
    try {
      if (!this.context) {
        const context = new AudioContext();
        this.context = context;
        this.sfx = context.createGain();
        this.music = context.createGain();
        this.sfx.connect(context.destination);
        this.music.connect(context.destination);
        this.setVolumes(this.volumes.sfx, this.volumes.music);
      }
      if (this.context.state !== 'running') void this.context.resume().catch(() => {});
    } catch {
      // Audio is optional on browsers without an available audio output.
    }
  }

  setVolumes(sfx: number, music: number): void {
    this.volumes = { sfx, music };
    const when = this.context?.currentTime ?? 0;
    this.sfx?.gain.setTargetAtTime(sfx / 100, when, 0.02);
    this.music?.gain.setTargetAtTime(this.musicOn ? music / 100 : 0, when, 0.025);
  }

  tick(playing: boolean): void {
    const context = this.context;
    const output = this.music;
    if (!context || !output) return;
    const enabled = playing && this.volumes.music > 0 && context.state === 'running';
    if (enabled !== this.musicOn) {
      this.musicOn = enabled;
      this.setVolumes(this.volumes.sfx, this.volumes.music);
      this.nextNote = context.currentTime;
    }
    if (!enabled) return;
    if (this.nextNote < context.currentTime - BEAT) this.nextNote = context.currentTime;
    while (this.nextNote < context.currentTime + 0.12) {
      const midi = MELODY[this.beat % MELODY.length]!;
      this.tone(output, frequency(midi), this.nextNote, 0.23, 0.075, 'triangle');
      if (this.beat % 4 === 0)
        this.tone(output, frequency(midi - 12), this.nextNote, 0.48, 0.095, 'sine');
      this.beat++;
      this.nextNote += BEAT;
    }
  }

  play(event: GameEvent): void {
    const output = this.sfx;
    if (!output || this.context?.state !== 'running' || !this.volumes.sfx) return;
    const start = this.context.currentTime;
    const cue = (
      notes: readonly number[],
      length: number,
      gain: number,
      shape: OscillatorType = 'sine',
    ) => {
      notes.forEach((note, index) =>
        this.tone(output, frequency(note), start + index * length * 0.72, length, gain, shape),
      );
    };
    switch (event.type) {
      case 'move':
        cue([49], 0.045, 0.065, 'triangle');
        break;
      case 'soft':
        cue([53], 0.035, 0.045);
        break;
      case 'rotate':
        cue([62, 69], 0.047, 0.085, 'triangle');
        break;
      case 'hold':
        cue([67, 57], 0.065, 0.1, 'triangle');
        break;
      case 'drop':
        cue([47, 34], 0.075, 0.19, 'triangle');
        break;
      case 'lock':
        cue([36], 0.055, 0.08);
        break;
      case 'clear':
        cue(
          event.relay || event.rows.length === 4 ? [62, 69, 74, 81] : [62, 66, 74],
          0.11,
          0.13,
          'triangle',
        );
        break;
      case 'level':
      case 'finish':
        cue([66, 73, 78, 85], 0.12, 0.14, 'triangle');
        break;
      case 'over':
        cue([60, 54, 47, 42], 0.14, 0.11, 'triangle');
        break;
      case 'start':
        cue([50, 57, 62], 0.085, 0.1, 'triangle');
        break;
    }
  }

  private tone(
    output: AudioNode,
    hz: number,
    start: number,
    length: number,
    gain: number,
    shape: OscillatorType,
  ): void {
    const context = this.context!;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = shape;
    oscillator.frequency.value = hz;
    envelope.gain.setValueAtTime(0.001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.009);
    envelope.gain.exponentialRampToValueAtTime(0.001, start + length);
    oscillator.connect(envelope).connect(output);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(start);
    oscillator.stop(start + length);
  }
}
