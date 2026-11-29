import { LEVEL_COUNT } from './config';
import { Level } from './level';

/** Gerencia os andares, criando cada um sob demanda. */
export class World {
  readonly seed: number;
  private levels: (Level | null)[] = [];

  constructor(seed: number) {
    this.seed = seed;
    this.ensure(0);
  }

  ensure(i: number): Level {
    const idx = Math.max(0, Math.min(LEVEL_COUNT - 1, i));
    let lv = this.levels[idx];
    if (!lv) {
      lv = new Level(idx, this.seed);
      this.levels[idx] = lv;
    }
    return lv;
  }

  at(i: number): Level { return this.ensure(i); }
  hasNext(i: number) { return i + 1 < LEVEL_COUNT; }
}
