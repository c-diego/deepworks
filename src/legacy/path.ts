import type { Level } from './level';

export interface Cell { x: number; y: number }

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** BFS em 4 vizinhos sobre o piso. Retorna o caminho sem a célula inicial. */
export function findPath(lv: Level, sx: number, sy: number, tx: number, ty: number): Cell[] | null {
  if (!lv.isFloor(tx, ty)) return null;
  if (sx === tx && sy === ty) return [];

  const w = lv.w;
  const start = sy * w + sx;
  const target = ty * w + tx;
  const prev = new Int32Array(w * lv.h).fill(-1);
  const seen = new Uint8Array(w * lv.h);
  const queue: number[] = [start];
  seen[start] = 1;
  let found = false;

  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    if (cur === target) { found = true; break; }
    const cx = cur % w;
    const cy = (cur / w) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!lv.isFloor(nx, ny)) continue;
      const ni = ny * w + nx;
      if (seen[ni]) continue;
      seen[ni] = 1;
      prev[ni] = cur;
      queue.push(ni);
    }
  }

  if (!found) return null;
  const out: Cell[] = [];
  let cur = target;
  while (cur !== start) {
    out.push({ x: cur % w, y: (cur / w) | 0 });
    cur = prev[cur];
  }
  return out.reverse();
}

/**
 * Caminho até ficar encostado no bloco (tx,ty), para poder cavá-lo.
 * Testa os quatro vizinhos e devolve o caminho mais curto.
 */
export function pathBeside(lv: Level, sx: number, sy: number, tx: number, ty: number): Cell[] | null {
  let best: Cell[] | null = null;
  for (const [dx, dy] of DIRS) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (!lv.isFloor(nx, ny)) continue;
    if (sx === nx && sy === ny) return [];
    const p = findPath(lv, sx, sy, nx, ny);
    if (!p) continue;
    if (!best || p.length < best.length) best = p;
  }
  return best;
}

export function isAdjacent(ax: number, ay: number, bx: number, by: number) {
  return Math.abs(ax - bx) + Math.abs(ay - by) === 1;
}
