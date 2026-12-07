import { PIECES, type Kind } from './pieces.ts';

export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export class Bag {
  private readonly random: () => number;
  private readonly queue: Kind[] = [];

  constructor(seed: number) {
    this.random = createRandom(seed);
  }

  peek(count: number): Kind[] {
    while (this.queue.length < count) {
      const fresh = [...PIECES];
      for (let i = fresh.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [fresh[i], fresh[j]] = [fresh[j]!, fresh[i]!];
      }
      this.queue.push(...fresh);
    }
    return this.queue.slice(0, count);
  }

  next(): Kind {
    this.peek(1);
    return this.queue.shift()!;
  }
}
