import {
  LEVEL_W, LEVEL_H, LEVELS, LEVEL_COUNT, ROCK, ROCK_AIR,
  MOUNTAIN, GATE, SPAWN, DEPOT, levelDefFor, type LevelDef,
} from './config';

function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Room { x: number; y: number; w: number; h: number }

export interface Prop { x: number; y: number; s: number }

export type DecoKind = 'lamp' | 'gear' | 'pipe' | 'boiler';
export interface Deco { x: number; y: number; kind: DecoKind; s: number }

export class Level {
  readonly w = LEVEL_W;
  readonly h = LEVEL_H;
  readonly index: number;
  readonly def: LevelDef;
  readonly rock: Int8Array;
  readonly ore: Int8Array;
  readonly down: Uint8Array;
  readonly up: Uint8Array;
  readonly gate: Uint8Array;
  readonly hoist: Uint8Array;
  readonly elev: Uint8Array;
  readonly trees: Prop[] = [];
  readonly boulders: Prop[] = [];
  readonly deco: Deco[] = [];
  spawn = { x: 10, y: 26 };

  constructor(index: number, seed: number) {
    this.index = index;
    this.def = levelDefFor(index);
    this.rock = new Int8Array(this.w * this.h);
    this.ore = new Int8Array(this.w * this.h).fill(-1);
    this.down = new Uint8Array(this.w * this.h);
    this.up = new Uint8Array(this.w * this.h);
    this.gate = new Uint8Array(this.w * this.h);
    this.hoist = new Uint8Array(this.w * this.h);
    this.elev = new Uint8Array(this.w * this.h);

    const rnd = mulberry32(seed + index * 7919 + 17);
    if (this.def.kind === 'surface') this.generateSurface(rnd);
    else this.generateMine(rnd);
    this.fixSpawn();
  }

  idx(x: number, y: number) { return y * this.w + x; }
  inBounds(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  isSolid(x: number, y: number) {
    return this.inBounds(x, y) && this.rock[y * this.w + x] !== ROCK_AIR;
  }
  isFloor(x: number, y: number) {
    return this.inBounds(x, y) && this.rock[y * this.w + x] === ROCK_AIR;
  }
  rockAt(x: number, y: number) {
    return this.inBounds(x, y) ? this.rock[y * this.w + x] : ROCK.Bedrock;
  }
  oreAt(x: number, y: number) {
    return this.inBounds(x, y) ? this.ore[y * this.w + x] : -1;
  }
  breakTile(x: number, y: number) {
    if (!this.inBounds(x, y)) return;
    const i = y * this.w + x;
    this.rock[i] = ROCK_AIR;
    this.ore[i] = -1;
    this.elev[i] = 0;
  }
  hasDoorDown(x: number, y: number) { return this.inBounds(x, y) && this.down[y * this.w + x] === 1; }
  hasDoorUp(x: number, y: number) { return this.inBounds(x, y) && this.up[y * this.w + x] === 1; }
  isDoor(x: number, y: number) {
    return this.inBounds(x, y) && (this.down[y * this.w + x] === 1 || this.up[y * this.w + x] === 1);
  }
  isGate(x: number, y: number) { return this.inBounds(x, y) && this.gate[y * this.w + x] === 1; }
  isHoist(x: number, y: number) { return this.inBounds(x, y) && this.hoist[y * this.w + x] === 1; }
  elevAt(x: number, y: number) { return this.inBounds(x, y) ? this.elev[y * this.w + x] : 0; }

  /* ------------------------------------------------------------ superfície */

  private generateSurface(rnd: () => number) {
    const { w, h } = this;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        this.rock[y * w + x] = border ? ROCK.Bedrock : ROCK_AIR;
      }
    }

    // a montanha: massa de rocha com elevação em terraços
    const cx = MOUNTAIN.x + MOUNTAIN.w / 2;
    const cy = MOUNTAIN.y + MOUNTAIN.h / 2;
    const rx = MOUNTAIN.w / 2;
    const ry = MOUNTAIN.h / 2;
    for (let y = MOUNTAIN.y; y < MOUNTAIN.y + MOUNTAIN.h; y++) {
      for (let x = MOUNTAIN.x; x < MOUNTAIN.x + MOUNTAIN.w; x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 1) continue;
        const i = y * w + x;
        this.rock[i] = d < 0.5 ? ROCK.Granite : ROCK.Stone;
        this.elev[i] = d < 0.42 ? 2 : d < 0.78 ? 1 : 0;
      }
    }

    // entrada da montanha: entalhe na face sul + porta
    for (let y = GATE.y; y <= GATE.y + 2; y++) {
      for (let x = GATE.x - 1; x <= GATE.x + 1; x++) this.carve(x, y);
    }
    this.carve(GATE.x, GATE.y - 1);
    this.down[this.idx(GATE.x, GATE.y)] = 1;
    this.gate[this.idx(GATE.x, GATE.y)] = 1;

    // árvores
    for (let i = 0; i < 90; i++) {
      const x = 2 + Math.floor(rnd() * (w - 4));
      const y = 2 + Math.floor(rnd() * (h - 4));
      if (!this.isFloor(x, y)) continue;
      if (x > MOUNTAIN.x - 3 && x < MOUNTAIN.x + MOUNTAIN.w + 2 && y < MOUNTAIN.y + MOUNTAIN.h + 2) continue;
      if (Math.abs(x - SPAWN.x) < 4 && Math.abs(y - SPAWN.y) < 4) continue;
      if (x > DEPOT.x - 3 && x < DEPOT.x + DEPOT.w + 2 && y > DEPOT.y - 6 && y < DEPOT.y + 4) continue;
      if (Math.abs(x - GATE.x) < 3 && y > GATE.y - 2 && y < GATE.y + 6) continue;
      this.trees.push({ x, y, s: 0.85 + rnd() * 0.5 });
    }

    // pedras soltas
    for (let i = 0; i < 26; i++) {
      const x = 2 + Math.floor(rnd() * (w - 4));
      const y = 2 + Math.floor(rnd() * (h - 4));
      if (!this.isFloor(x, y)) continue;
      if (x > MOUNTAIN.x - 3 && x < MOUNTAIN.x + MOUNTAIN.w + 2 && y < MOUNTAIN.y + MOUNTAIN.h + 2) continue;
      if (this.down[this.idx(x, y)] || this.up[this.idx(x, y)]) continue;
      this.boulders.push({ x, y, s: 0.7 + rnd() * 0.6 });
    }

    this.spawn = { x: SPAWN.x, y: SPAWN.y };

    // adereços steampunk no acampamento
    const put = (x: number, y: number, kind: DecoKind, s = 1) => {
      if (this.isFloor(x, y)) this.deco.push({ x, y, kind, s });
    };
    put(DEPOT.x - 3, DEPOT.y + 2, 'boiler', 1.1);
    put(DEPOT.x + DEPOT.w + 1, DEPOT.y + 1, 'pipe', 1);
    put(DEPOT.x + DEPOT.w + 3, DEPOT.y + 2, 'lamp', 1);
    put(18, 22, 'lamp', 1);
    put(24, 21, 'lamp', 1);
    put(20, 17, 'gear', 1.1);
    put(29, 20, 'gear', 0.9);
    put(15, 21, 'pipe', 0.85);
    put(22, 24, 'gear', 0.75);
  }

  /* ------------------------------------------------------------ mina */

  private generateMine(rnd: () => number) {
    const { w, h } = this;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        let r: number = border ? ROCK.Bedrock : this.def.rock;
        if (!border && this.def.mix > 0 && rnd() < this.def.mix) r = Math.min(2, r + 1);
        this.rock[y * w + x] = r;
      }
    }

    const rooms: Room[] = [];
    if (this.index === 1) {
      rooms.push({ x: 15, y: 16, w: 9, h: 7 });
      rooms.push({ x: 6, y: 6, w: 7, h: 5 });
      rooms.push({ x: 27, y: 27, w: 8, h: 6 });
    } else {
      const n = 8 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const rw = 4 + Math.floor(rnd() * 5);
        const rh = 3 + Math.floor(rnd() * 4);
        rooms.push({
          x: 2 + Math.floor(rnd() * (w - rw - 4)),
          y: 2 + Math.floor(rnd() * (h - rh - 4)),
          w: rw,
          h: rh,
        });
      }
    }

    for (const r of rooms) this.carveRect(r.x, r.y, r.w, r.h);
    for (let i = 1; i < rooms.length; i++) this.connect(rooms[i - 1], rooms[i]);

    this.scatterOre(rnd);

    // portas: uma de saída (sobe) e uma de descida, em salas distintas
    const a = rooms[0];
    const ax = Math.floor(a.x + a.w / 2);
    const ay = Math.floor(a.y + a.h / 2);
    this.up[this.idx(ax, ay)] = 1;
    this.spawn = { x: ax, y: ay };

    // guincho ao lado da escada de subida: esvazia a mochila sem voltar à superfície
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (this.isFloor(ax + dx, ay + dy)) {
        this.hoist[this.idx(ax + dx, ay + dy)] = 1;
        break;
      }
    }

    if (this.index + 1 < LEVEL_COUNT && rooms.length > 1) {
      const b = rooms[rooms.length - 1];
      const bx = Math.floor(b.x + b.w / 2);
      const by = Math.floor(b.y + b.h / 2);
      this.down[this.idx(bx, by)] = 1;
    }
  }

  /* ------------------------------------------------------------ helpers */

  private carve(x: number, y: number) {
    if (!this.inBounds(x, y)) return;
    const i = y * this.w + x;
    if (this.rock[i] === ROCK.Bedrock) return;
    this.rock[i] = ROCK_AIR;
    this.ore[i] = -1;
    this.elev[i] = 0;
  }

  private carveRect(x: number, y: number, w: number, h: number) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.carve(i, j);
  }

  private connect(a: Room, b: Room) {
    const ax = Math.floor(a.x + a.w / 2);
    const ay = Math.floor(a.y + a.h / 2);
    const bx = Math.floor(b.x + b.w / 2);
    const by = Math.floor(b.y + b.h / 2);

    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx);
    for (let x = x0; x <= x1; x++) { this.carve(x, ay); this.carve(x, ay + 1); }
    const y0 = Math.min(ay, by), y1 = Math.max(ay, by);
    for (let y = y0; y <= y1; y++) { this.carve(bx, y); this.carve(bx + 1, y); }
  }

  private hasFloorNeighbor(x: number, y: number) {
    return this.isFloor(x + 1, y) || this.isFloor(x - 1, y) || this.isFloor(x, y + 1) || this.isFloor(x, y - 1);
  }

  /** Minério só nas paredes visíveis (encostadas em piso). */
  private scatterOre(rnd: () => number) {
    const { w, h } = this;
    const frontier: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (this.rock[i] === ROCK_AIR || this.rock[i] === ROCK.Bedrock) continue;
        if (this.hasFloorNeighbor(x, y)) frontier.push(i);
      }
    }
    if (!frontier.length) return;

    const target = Math.floor(frontier.length * 0.36);
    let placed = 0;
    let guard = 0;
    while (placed < target && guard++ < target * 6) {
      const start = frontier[Math.floor(rnd() * frontier.length)];
      if (this.ore[start] !== -1) continue;
      const rare = rnd() < 0.22;
      const oreId = rare ? this.def.ores[1] : this.def.ores[0];
      let x = start % w;
      let y = Math.floor(start / w);
      const len = 4 + Math.floor(rnd() * 8);
      for (let s = 0; s < len; s++) {
        if (this.inBounds(x, y)) {
          const i = y * w + x;
          if (this.rock[i] !== ROCK_AIR && this.rock[i] !== ROCK.Bedrock && this.ore[i] === -1) {
            this.ore[i] = oreId;
            placed++;
          }
        }
        x += rnd() < 0.5 ? 1 : -1;
        y += rnd() < 0.5 ? 1 : -1;
      }
    }
  }

  /** Cresce um veio novo numa parede visível (minério que se renova). */
  growOre(amount: number, avoidX = -99, avoidY = -99): number[] {
    const frontier: number[] = [];
    const { w, h } = this;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (this.rock[i] === ROCK_AIR || this.rock[i] === ROCK.Bedrock) continue;
        if (this.ore[i] !== -1) continue;
        if (!this.hasFloorNeighbor(x, y)) continue;
        if (Math.abs(x - avoidX) + Math.abs(y - avoidY) < 3) continue;
        frontier.push(i);
      }
    }
    if (!frontier.length) return [];

    let placed = 0;
    let guard = 0;
    const changed: number[] = [];
    while (placed < amount && guard++ < amount * 12) {
      const start = frontier[Math.floor(Math.random() * frontier.length)];
      if (this.ore[start] !== -1) continue;
      const rare = Math.random() < 0.25;
      const oreId = rare ? this.def.ores[1] : this.def.ores[0];
      let x = start % w;
      let y = Math.floor(start / w);
      const len = 3 + Math.floor(Math.random() * 4);
      for (let s = 0; s < len; s++) {
        if (this.inBounds(x, y)) {
          const i = y * w + x;
          if (this.rock[i] !== ROCK_AIR && this.rock[i] !== ROCK.Bedrock && this.ore[i] === -1) {
            this.ore[i] = oreId;
            changed.push(i);
            placed++;
          }
        }
        x += Math.random() < 0.5 ? 1 : -1;
        y += Math.random() < 0.5 ? 1 : -1;
      }
    }
    return changed;
  }

  oreCount(): number {
    let n = 0;
    for (let i = 0; i < this.ore.length; i++) if (this.ore[i] >= 0) n++;
    return n;
  }

  private fixSpawn() {
    if (this.isFloor(this.spawn.x, this.spawn.y)) return;
    for (let r = 1; r < 24; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (this.isFloor(this.spawn.x + dx, this.spawn.y + dy)) {
            this.spawn = { x: this.spawn.x + dx, y: this.spawn.y + dy };
            return;
          }
        }
      }
    }
  }
}

export { mulberry32 };
