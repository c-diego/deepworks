// Mundos em voxels. Cada andar da mina é um mundo separado ("dimensão"),
// ligado ao de cima por um portal.

export const VX = 48;
export const VY = 28;
export const VZ = 48;
export const SURFACE_Y = 14;

export const AIR = -1;
export const ROCK_DIRT = 0;
export const ROCK_STONE = 1;
export const ROCK_GRANITE = 2;
export const ROCK_BEDROCK = 3;
export const ORE_BASE = 4;
export const ORE_COUNT = 5;
export const GRASS = ORE_BASE + ORE_COUNT;

export function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function isOre(t: number) { return t >= ORE_BASE && t < ORE_BASE + ORE_COUNT; }
export function oreId(t: number) { return t - ORE_BASE; }

export interface Hit { x: number; y: number; z: number; nx: number; ny: number; nz: number; type: number }
export interface Portal { x: number; y: number; z: number; to: number; kind: 'down' | 'up' | 'return' }

export const PATH_SEGMENTS: [number, number][][] = [
  // caminho ?nico: porta da casa -> entrada da mina
  [[15.9, 24.7], [18.6, 26.0], [21.4, 27.8], [24.4, 29.6], [27.6, 30.4], [31, 26.6], [35, 23.4], [39, 22]],
];

export const PATH_POINTS: [number, number][] = PATH_SEGMENTS.flat();

export type WorldKind = 'surface' | 'mine';

export class VoxelWorld {
  readonly data: Int8Array;
  readonly seed: number;
  readonly kind: WorldKind;
  readonly level: number;
  readonly portals: Portal[] = [];
  /** blocos escavados pelo jogador (o mesher abre buraco de verdade neles) */
  readonly dug = new Set<number>();

  constructor(kind: WorldKind, level: number, seed = 1337) {
    this.seed = seed;
    this.kind = kind;
    this.level = level;
    this.data = new Int8Array(VX * VY * VZ).fill(AIR);
    const rnd = mulberry32(seed + level * 7919 + (kind === 'surface' ? 3 : 101));
    if (kind === 'surface') this.generateSurface(rnd);
    else this.generateMine(rnd);
  }

  idx(x: number, y: number, z: number) { return (y * VZ + z) * VX + x; }
  inBounds(x: number, y: number, z: number) {
    return x >= 0 && y >= 0 && z >= 0 && x < VX && y < VY && z < VZ;
  }
  get(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return y < 0 ? ROCK_BEDROCK : AIR;
    return this.data[this.idx(x, y, z)];
  }
  isSolid(x: number, y: number, z: number) { return this.get(x, y, z) !== AIR; }
  set(x: number, y: number, z: number, t: number) {
    if (!this.inBounds(x, y, z)) return;
    const i = this.idx(x, y, z);
    this.data[i] = t;
    if (t !== AIR) this.dug.delete(i);
  }

  isDug(x: number, y: number, z: number) {
    if (!this.inBounds(x, y, z)) return false;
    return this.dug.has(this.idx(x, y, z));
  }
  remove(x: number, y: number, z: number) {
    if (!this.inBounds(x, y, z)) return AIR;
    const i = this.idx(x, y, z);
    const t = this.data[i];
    this.data[i] = AIR;
    this.dug.add(i);
    return t;
  }

  /** primeiro bloco sólido de cima para baixo (topo do terreno) */
  surfaceYAt(x: number, z: number): number {
    for (let y = VY - 1; y >= 0; y--) {
      if (this.isSolid(x, y, z)) return y;
    }
    return 0;
  }

  /* ------------------------------------------------------------ superfície */

  private generateSurface(rnd: () => number) {
    const distToPath = (x: number, z: number) => {
      let best = 1e9;
      for (const seg of PATH_SEGMENTS) {
        for (let i = 0; i < seg.length - 1; i++) {
          const [ax, az] = seg[i];
          const [bx, bz] = seg[i + 1];
          const dx = bx - ax;
          const dz = bz - az;
          const len2 = dx * dx + dz * dz || 1;
          let t = ((x - ax) * dx + (z - az) * dz) / len2;
          t = Math.max(0, Math.min(1, t));
          best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
        }
      }
      return best;
    };

    const flatZone = (x: number, z: number) =>
      (x >= 5 && x <= 38 && z >= 14 && z <= 39) || (x >= 34 && x <= 43 && z >= 18 && z <= 30);

    for (let z = 0; z < VZ; z++) {
      for (let x = 0; x < VX; x++) {
        // relevo: soma de ondas, suavizada perto da vila e da estrada
        const n =
          Math.sin(x * 0.31 + 1.7) * 0.95 +
          Math.sin(z * 0.26 + 0.4) * 0.85 +
          Math.sin((x + z) * 0.12) * 1.15 +
          Math.sin((x - z) * 0.07) * 0.7;
        let delta = Math.round(n * 0.85);

        const p = distToPath(x, z);
        if (flatZone(x, z)) delta = 0;
        else if (p < 4) delta = Math.round(delta * (p / 4));

        const top = 13 + delta;
        for (let y = 0; y <= top; y++) {
          let t: number = y === 0 ? ROCK_BEDROCK : y >= 11 ? ROCK_DIRT : y >= 6 ? ROCK_STONE : ROCK_GRANITE;
          if (y === top) t = p < 1.7 ? ROCK_DIRT : GRASS;
          this.set(x, y, z, t);
        }
      }
    }

    // o morro da mina
    const mx = 39, mz = 14, mr = 8;
    for (let z = mz - mr; z <= mz + mr; z++) {
      for (let x = mx - mr; x <= mx + mr; x++) {
        const d = Math.hypot(x - mx, z - mz) / mr;
        if (d > 1) continue;
        const wob = Math.sin(x * 0.9 + 1.3) * 0.9 + Math.sin(z * 1.1) * 0.7;
        const h = Math.max(0, Math.round((d < 0.78 ? 12 : d < 0.9 ? 8 : d < 0.98 ? 3 : 0) + wob * (1 - d)));
        for (let y = SURFACE_Y; y < SURFACE_Y + h; y++) {
          this.set(x, y, z, y > SURFACE_Y + h - 2 ? ROCK_STONE : ROCK_DIRT);
        }
      }
    }

    // a montanha ? maci?a: a entrada ? um portal encostado na encosta
    // t?nel de entrada escavado na encosta (o portal fica no fundo do t?nel)
    for (let z = 15; z <= 24; z++) {
      for (let x = 36; x <= 42; x++) {
        const dx = Math.abs(x - 39);
        if (dx > 2.6) continue;
        // piso plano de terra batida
        this.set(x, SURFACE_Y - 1, z, ROCK_DIRT);
        for (let yy = SURFACE_Y - 2; yy < SURFACE_Y; yy++) this.set(x, yy, z, ROCK_DIRT);
        const arch = 4.8 - (dx / 2.6) * (dx / 2.6) * 1.3;
        for (let y = SURFACE_Y; y <= SURFACE_Y + 6; y++) {
          if (y <= SURFACE_Y + arch) this.set(x, y, z, AIR);
        }
      }
    }

    this.portals.push({ x: 39, y: SURFACE_Y, z: 17, to: 1, kind: 'down' });
  }

  /* ------------------------------------------------------------ mina */

  private generateMine(rnd: () => number) {
    for (let y = 0; y < VY; y++) {
      for (let z = 0; z < VZ; z++) {
        for (let x = 0; x < VX; x++) {
          let t: number = y < 4 ? ROCK_GRANITE : y < 11 ? ROCK_STONE : ROCK_DIRT;
          if (y === 0 || y === VY - 1) t = ROCK_BEDROCK;
          if (x === 0 || x === VX - 1 || z === 0 || z === VZ - 1) t = ROCK_BEDROCK;
          if (rnd() < 0.12) t = y < 6 ? ROCK_GRANITE : ROCK_STONE;
          this.set(x, y, z, t);
        }
      }
    }

    // câmara de chegada
    const sx = 10, sy = 8, sz = 10;
    this.carveBox(sx, sy, sz, 8, 5, 8);
    this.portals.push({ x: sx, y: sy - 2, z: sz, to: this.level - 1, kind: 'up' });

    // galerias
    const walks = 5;
    for (let w = 0; w < walks; w++) {
      let x = 4 + Math.floor(rnd() * (VX - 8));
      let y = 4 + Math.floor(rnd() * 12);
      let z = 4 + Math.floor(rnd() * (VZ - 8));
      for (let step = 0; step < 200; step++) {
        this.carveBox(x, y, z, 3, 3, 3);
        if (rnd() < 0.07) this.carveBox(x, y, z, 6, 4, 6);
        const r = rnd();
        if (r < 0.4) x += rnd() < 0.5 ? 2 : -2;
        else if (r < 0.8) z += rnd() < 0.5 ? 2 : -2;
        else y += rnd() < 0.6 ? -2 : 2;
        x = Math.max(3, Math.min(VX - 4, x));
        z = Math.max(3, Math.min(VZ - 4, z));
        y = Math.max(3, Math.min(VY - 5, y));
      }
    }

    // portal de descida no canto mais distante alcançável
    const far = this.farthestFloor(sx, sz);
    this.carveBox(far.x, far.y, far.z, 4, 4, 4);
    this.portals.push({ x: far.x, y: far.y - 1, z: far.z, to: this.level + 1, kind: 'down' });

    this.scatterOre(rnd);
  }

  private farthestFloor(sx: number, sz: number) {
    let best = { x: sx, y: 8, z: sz };
    let bd = -1;
    for (let y = 3; y < VY - 2; y++) {
      for (let z = 2; z < VZ - 2; z++) {
        for (let x = 2; x < VX - 2; x++) {
          if (this.get(x, y, z) !== AIR) continue;
          if (this.get(x, y - 1, z) !== AIR) continue;
          const d = (x - sx) * (x - sx) + (z - sz) * (z - sz) + (y - 8) * (y - 8) * 0.3;
          if (d > bd) { bd = d; best = { x, y, z }; }
        }
      }
    }
    return best;
  }

  private carveBox(cx: number, cy: number, cz: number, w: number, h: number, d: number) {
    const x0 = cx - (w >> 1), y0 = cy - (h >> 1), z0 = cz - (d >> 1);
    for (let y = y0; y < y0 + h; y++) {
      for (let z = z0; z < z0 + d; z++) {
        for (let x = x0; x < x0 + w; x++) {
          if (x < 1 || z < 1 || y < 1 || x > VX - 2 || z > VZ - 2 || y > VY - 2) continue;
          this.set(x, y, z, AIR);
        }
      }
    }
  }

  private scatterOre(rnd: () => number) {
    const nb = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

    // blocos de rocha com alguma face livre (? o que o jogador v?)
    const exposed: number[] = [];
    for (let y = 1; y < VY - 1; y++) {
      for (let z = 1; z < VZ - 1; z++) {
        for (let x = 1; x < VX - 1; x++) {
          if (!this.isSolid(x, y, z)) continue;
          const t = this.get(x, y, z);
          if (t === ROCK_BEDROCK || t === GRASS) continue;
          for (const [dx, dy, dz] of nb) {
            if (!this.isSolid(x + dx, y + dy, z + dz)) { exposed.push(this.idx(x, y, z)); break; }
          }
        }
      }
    }
    if (!exposed.length) return;

    // veios: sementes crescem formando aglomerados, com alguns veios gordos
    const target = Math.floor(exposed.length * 0.30);
    let placed = 0;
    let guard = 0;
    while (placed < target && guard++ < target * 4) {
      const start = exposed[Math.floor(rnd() * exposed.length)];
      const sx = start % VX;
      const sz = Math.floor(start / VX) % VZ;
      const sy = Math.floor(start / (VX * VZ));
      const t0 = this.get(sx, sy, sz);
      if (!this.isSolid(sx, sy, sz) || isOre(t0) || t0 === ROCK_BEDROCK) continue;

      const tipo = ORE_BASE + this.pickOre(sy, rnd);
      const gordo = rnd() < 0.12;
      const size = gordo ? 8 + Math.floor(rnd() * 5) : 3 + Math.floor(rnd() * 4);

      const frontier: [number, number, number][] = [[sx, sy, sz]];
      let made = 0;
      while (frontier.length && made < size) {
        const k = Math.floor(rnd() * frontier.length);
        const [x, y, z] = frontier.splice(k, 1)[0];
        if (x < 1 || y < 1 || z < 1 || x > VX - 2 || y > VY - 2 || z > VZ - 2) continue;
        const t = this.get(x, y, z);
        if (!this.isSolid(x, y, z) || isOre(t) || t === ROCK_BEDROCK) continue;
        this.set(x, y, z, tipo);
        made++;
        placed++;
        for (const [dx, dy, dz] of nb) frontier.push([x + dx, y + dy, z + dz]);
      }
    }
  }

  /**
   * Sorteia o minério por profundidade real (andar + altura dentro do andar).
   * Raso puxa carvão/cobre; fundo puxa latão/éter.
   */
  private pickOre(y: number, rnd: () => number) {
    const globalDepth = Math.max(0, (this.level - 1) * 22 + (VY - 1 - y));
    const t = Math.max(0, Math.min(1, globalDepth / 180));

    // pesos nas âncoras de profundidade: rasa -> funda
    const anchors = [
      [0.62, 0.30, 0.06, 0.015, 0.005],
      [0.30, 0.40, 0.22, 0.06, 0.02],
      [0.10, 0.25, 0.35, 0.22, 0.08],
      [0.03, 0.10, 0.27, 0.38, 0.22],
    ];

    const seg = Math.min(2, Math.floor(t * 3));
    const f = t * 3 - seg;
    let total = 0;
    const w: number[] = [];
    for (let i = 0; i < 5; i++) {
      const val = anchors[seg][i] * (1 - f) + anchors[seg + 1][i] * f;
      w.push(val);
      total += val;
    }

    let r = rnd() * total;
    for (let i = 0; i < 5; i++) {
      r -= w[i];
      if (r <= 0) return i;
    }
    return 0;
  }

  /** DDA: primeiro bloco sólido atingido pelo raio. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number): Hit | null {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = Math.abs(1 / dx);
    const tDeltaY = Math.abs(1 / dy);
    const tDeltaZ = Math.abs(1 / dz);
    let tMaxX = ((dx > 0 ? x + 1 - ox : ox - x)) * tDeltaX;
    let tMaxY = ((dy > 0 ? y + 1 - oy : oy - y)) * tDeltaY;
    let tMaxZ = ((dz > 0 ? z + 1 - oz : oz - z)) * tDeltaZ;
    let nx = 0, ny = 0, nz = 0;

    for (let i = 0; i < 256; i++) {
      const t = this.get(x, y, z);
      if (t !== AIR) return { x, y, z, nx, ny, nz, type: t };

      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        if (tMaxX > maxDist) break;
        x += stepX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
      } else if (tMaxY < tMaxZ) {
        if (tMaxY > maxDist) break;
        y += stepY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
      } else {
        if (tMaxZ > maxDist) break;
        z += stepZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
      }
    }
    return null;
  }
}
