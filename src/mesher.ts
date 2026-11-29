// Casca visual do mundo: campo de densidade a partir dos voxels + marching tetrahedra.
// O mundo continua em grade (mineração/colisão); só o desenho é suavizado.

import * as THREE from 'three';
import { VoxelWorld, VX, VY, VZ, AIR, ORE_BASE, ORE_COUNT, GRASS } from './voxel';
import { ORES } from './config';

export const CHUNK = 16;
export const NCX = Math.ceil(VX / CHUNK);
export const NCY = Math.ceil(VY / CHUNK);
export const NCZ = Math.ceil(VZ / CHUNK);

// campo nos vértices da grade: -1 = sólido, +1 = ar
const FX = VX + 1;
const FY = VY + 1;
const FZ = VZ + 1;
const fidx = (i: number, j: number, k: number) => (j * FZ + k) * FX + i;

/** valor em um ponto da grade = média dos até 8 blocos ao redor */
function latticeValue(world: VoxelWorld, i: number, j: number, k: number) {
  // bloco cavado pelo jogador: o canto vira ar na hora, sen?o o buraco
  // nunca aparece (a m?dia de 8 vizinhos continua negativa)
  for (let dj = 0; dj < 2; dj++) {
    for (let dk = 0; dk < 2; dk++) {
      for (let di = 0; di < 2; di++) {
        if (world.isDug(i - 1 + di, j - 1 + dj, k - 1 + dk)) return 1;
      }
    }
  }
  let sum = 0;
  for (let dj = 0; dj < 2; dj++) {
    for (let dk = 0; dk < 2; dk++) {
      for (let di = 0; di < 2; di++) {
        const x = i - 1 + di;
        const y = j - 1 + dj;
        const z = k - 1 + dk;
        const solid = x < 0 || z < 0 || x >= VX || z >= VZ || y < 0 ? true : world.isSolid(x, y, z);
        sum += solid ? -1 : 1;
      }
    }
  }
  // micro-desvio para nunca cair em 0 exato (parede plana degenerava tri?ngulos)
  let h = i * 374761393 + j * 668265263 + k * 2147483647;
  h = (h ^ (h >>> 13)) * 1274126177;
  const noise = (((h ^ (h >>> 16)) >>> 0) / 4294967296 - 0.5) * 0.02;
  return sum / 8 - 0.1 + noise;
}

export function buildField(world: VoxelWorld) {
  const f = new Float32Array(FX * FY * FZ);
  for (let j = 0; j < FY; j++) {
    for (let k = 0; k < FZ; k++) {
      for (let i = 0; i < FX; i++) f[fidx(i, j, k)] = latticeValue(world, i, j, k);
    }
  }
  return f;
}

/** atualiza só os 8 pontos da grade em volta do bloco alterado */
export function updateFieldAround(f: Float32Array, world: VoxelWorld, x: number, y: number, z: number) {
  for (let j = y; j <= y + 1; j++) {
    for (let k = z; k <= z + 1; k++) {
      for (let i = x; i <= x + 1; i++) {
        if (i < 0 || j < 0 || k < 0 || i >= FX || j >= FY || k >= FZ) continue;
        f[fidx(i, j, k)] = latticeValue(world, i, j, k);
      }
    }
  }
}

/* ---------------------------------------------------------------- cores */

const COL_DIRT = new THREE.Color(0x9a7650);
const COL_STONE = new THREE.Color(0x75808c);
const COL_GRANITE = new THREE.Color(0x7a6272);
const COL_GRASS = new THREE.Color(0x6c7b42);
const COL_BEDROCK = new THREE.Color(0x33343a);

function vhash(x: number, y: number, z: number) {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263 + (z | 0) * 1274126177;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

/** ru?do de valor 3D com interpola??o suave */
function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  const sz = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c00 = l(vhash(xi, yi, zi), vhash(xi + 1, yi, zi), sx);
  const c10 = l(vhash(xi, yi + 1, zi), vhash(xi + 1, yi + 1, zi), sx);
  const c01 = l(vhash(xi, yi, zi + 1), vhash(xi + 1, yi, zi + 1), sx);
  const c11 = l(vhash(xi, yi + 1, zi + 1), vhash(xi + 1, yi + 1, zi + 1), sx);
  return l(l(c00, c10, sy), l(c01, c11, sy), sz);
}

function blockColor(t: number) {
  if (t === AIR) return null;
  if (t >= ORE_BASE && t < ORE_BASE + ORE_COUNT) return new THREE.Color(ORES[t - ORE_BASE].color).multiplyScalar(1.9);
  if (t === GRASS) return COL_GRASS;
  if (t === 0) return COL_DIRT;
  if (t === 1) return COL_STONE;
  if (t === 2) return COL_GRANITE;
  return COL_BEDROCK;
}

/* ---------------------------------------------------------------- marching tets */

const TETS: [number, number, number, number][] = [
  [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6],
  [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6],
];

const CORNER: [number, number, number][] = [
  [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
  [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1],
];

const TET_EDGES: [number, number][] = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

export interface ChunkMesh {
  geometry: THREE.BufferGeometry;
  tris: number;
}

export function marchChunk(f: Float32Array, world: VoxelWorld, cx: number, cy: number, cz: number): ChunkMesh | null {
  const i0 = cx * CHUNK, j0 = cy * CHUNK, k0 = cz * CHUNK;
  const i1 = Math.min(FX - 2, i0 + CHUNK - 1);
  const j1 = Math.min(FY - 2, j0 + CHUNK - 1);
  const k1 = Math.min(FZ - 2, k0 + CHUNK - 1);

  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];

  const v = new Float32Array(8);
  const cp: [number, number, number][] = CORNER.map(() => [0, 0, 0]);

  const pushVert = (
    px: number, py: number, pz: number,
    nx: number, ny: number, nz: number,
  ) => {
    // cor do bloco mais próximo, do lado sólido
    const bx = Math.floor(px - nx * 0.5);
    const by = Math.floor(py - ny * 0.5);
    const bz = Math.floor(pz - nz * 0.5);
    const t = world.get(bx, by, bz);
    const c = blockColor(t) ?? COL_STONE;
    let cr = c.r, cg = c.g, cb = c.b;
    if (t >= ORE_BASE && t < ORE_BASE + ORE_COUNT) {
      // veio: manchas escuras de matriz rochosa + n?cleos cristalinos brilhantes
      const def = ORES[t - ORE_BASE];
      const core = new THREE.Color(def.core);
      const n = vnoise(px * 3.4, py * 3.4, pz * 3.4) * 0.5
              + vnoise(px * 7.6 + 13.7, py * 7.6, pz * 7.6) * 0.3
              + vnoise(px * 15.3 + 41.1, py * 15.3, pz * 15.3) * 0.2;

      if (n > 0.52) {
        // cristal: clareia na dire??o do n?cleo e ganha brilho
        const k = Math.min(1, (n - 0.52) / 0.22);
        const tgt = 0.55 + k * 0.45;
        cr = cr + (core.r * 2.0 - cr) * tgt;
        cg = cg + (core.g * 2.0 - cg) * tgt;
        cb = cb + (core.b * 2.0 - cb) * tgt;
      } else if (n < 0.38) {
        // fissura: rocha escura em volta do veio
        const k = 1 - n / 0.38;
        cr *= 0.5 - k * 0.14;
        cg *= 0.5 - k * 0.14;
        cb *= 0.5 - k * 0.14;
      } else {
        // matriz: leve varia??o de tom
        const k = 0.85 + n * 0.3;
        cr *= k; cg *= k; cb *= k;
      }
    }

    pos.push(px, py, pz);
    nor.push(nx, ny, nz);

    // variação sutil por posição
    const shade = 0.88 + (((px * 31 + py * 17 + pz * 13) | 0) % 19) / 19 * 0.2;
    col.push(cr * shade, cg * shade, cb * shade);

    // UV pela face dominante
    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const az = Math.abs(nz);
    if (ay >= ax && ay >= az) uv.push(px * 0.55, pz * 0.55);
    else if (ax >= az) uv.push(pz * 0.55, py * 0.55);
    else uv.push(px * 0.55, py * 0.55);
  };


  for (let j = j0; j <= j1; j++) {
    for (let k = k0; k <= k1; k++) {
      for (let i = i0; i <= i1; i++) {
        v[0] = f[fidx(i, j, k)];
        v[1] = f[fidx(i + 1, j, k)];
        v[2] = f[fidx(i + 1, j, k + 1)];
        v[3] = f[fidx(i, j, k + 1)];
        v[4] = f[fidx(i, j + 1, k)];
        v[5] = f[fidx(i + 1, j + 1, k)];
        v[6] = f[fidx(i + 1, j + 1, k + 1)];
        v[7] = f[fidx(i, j + 1, k + 1)];

        let anyNeg = false;
        let anyPos = false;
        for (let t = 0; t < 8; t++) {
          if (v[t] < 0) anyNeg = true;
          else anyPos = true;
          cp[t] = [i + CORNER[t][0], j + CORNER[t][1], k + CORNER[t][2]];
        }
        if (!(anyNeg && anyPos)) continue;

        for (const tet of TETS) {
          const a = tet[0], b2 = tet[1], c2 = tet[2], d2 = tet[3];
          const va = v[a], vb = v[b2], vc = v[c2], vd = v[d2];
          const negA = va < 0, negB = vb < 0, negC = vc < 0, negD = vd < 0;
          if (negA === negB && negB === negC && negC === negD) continue;

          const tv = [va, vb, vc, vd];
          const tp = [cp[a], cp[b2], cp[c2], cp[d2]];

          const pts: number[][] = [];
          for (const [e0, e1] of TET_EDGES) {
            const s0 = tv[e0] < 0;
            const s1 = tv[e1] < 0;
            if (s0 === s1) continue;
            const den = tv[e0] - tv[e1];
            if (Math.abs(den) < 1e-6) continue;
            const t = Math.max(0, Math.min(1, tv[e0] / den));
            pts.push([
              tp[e0][0] + (tp[e1][0] - tp[e0][0]) * t,
              tp[e0][1] + (tp[e1][1] - tp[e0][1]) * t,
              tp[e0][2] + (tp[e1][2] - tp[e0][2]) * t,
            ]);
          }
          if (pts.length < 3) continue;

          // gradiente do campo no tetraedro (aponta do s?lido para o ar)
          const ax0 = tp[1][0] - tp[0][0], ay0 = tp[1][1] - tp[0][1], az0 = tp[1][2] - tp[0][2];
          const bx0 = tp[2][0] - tp[0][0], by0 = tp[2][1] - tp[0][1], bz0 = tp[2][2] - tp[0][2];
          const cx0 = tp[3][0] - tp[0][0], cy0 = tp[3][1] - tp[0][1], cz0 = tp[3][2] - tp[0][2];
          const dv1 = tv[1] - tv[0], dv2 = tv[2] - tv[0], dv3 = tv[3] - tv[0];
          const det =
            ax0 * (by0 * cz0 - bz0 * cy0) -
            ay0 * (bx0 * cz0 - bz0 * cx0) +
            az0 * (bx0 * cy0 - by0 * cx0);
          let gx = 0, gy = 0, gz = 0;
          if (Math.abs(det) > 1e-9) {
            gx = (dv1 * (by0 * cz0 - bz0 * cy0) - ay0 * (dv2 * cz0 - bz0 * dv3) + az0 * (dv2 * cy0 - by0 * dv3)) / det;
            gy = (ax0 * (dv2 * cz0 - bz0 * dv3) - dv1 * (bx0 * cz0 - bz0 * cx0) + az0 * (bx0 * dv3 - dv2 * cx0)) / det;
            gz = (ax0 * (by0 * dv3 - dv2 * cy0) - ay0 * (bx0 * dv3 - dv2 * cx0) + dv1 * (bx0 * cy0 - by0 * cx0)) / det;
          }
          const gl = Math.hypot(gx, gy, gz) || 1;
          const dirx = gx / gl, diry = gy / gl, dirz = gz / gl;

          // ordena o quad em volta do centro, no plano perpendicular ao eixo dominante
          if (pts.length === 4) {
            const axAxis = Math.abs(dirx) > Math.abs(diry)
              ? (Math.abs(dirx) > Math.abs(dirz) ? 0 : 2)
              : (Math.abs(diry) > Math.abs(dirz) ? 1 : 2);
            const u = axAxis === 0 ? 1 : 0;
            const w = axAxis === 2 ? 1 : 2;
            let ccx = 0, ccy = 0, ccz = 0;
            for (const p of pts) { ccx += p[0]; ccy += p[1]; ccz += p[2]; }
            ccx /= 4; ccy /= 4; ccz /= 4;
            const c = [ccx, ccy, ccz];
            pts.sort((p1, p2) => Math.atan2(p1[w] - c[w], p1[u] - c[u]) - Math.atan2(p2[w] - c[w], p2[u] - c[u]));
          }

          // triangula em leque
          for (let t2 = 1; t2 < pts.length - 1; t2++) {
            const A = pts[0], B = pts[t2], C = pts[t2 + 1];
            const e1x = B[0] - A[0], e1y = B[1] - A[1], e1z = B[2] - A[2];
            const e2x = C[0] - A[0], e2y = C[1] - A[1], e2z = C[2] - A[2];
            let nx = e1y * e2z - e1z * e2y;
            let ny = e1z * e2x - e1x * e2z;
            let nz = e1x * e2y - e1y * e2x;
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl; ny /= nl; nz /= nl;

            if (nx * dirx + ny * diry + nz * dirz < 0) {
              pushVert(A[0], A[1], A[2], -nx, -ny, -nz);
              pushVert(C[0], C[1], C[2], -nx, -ny, -nz);
              pushVert(B[0], B[1], B[2], -nx, -ny, -nz);
            } else {
              pushVert(A[0], A[1], A[2], nx, ny, nz);
              pushVert(B[0], B[1], B[2], nx, ny, nz);
              pushVert(C[0], C[1], C[2], nx, ny, nz);
            }
          }
        }
      }
    }
  }

  if (!pos.length) return null;

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return { geometry: g, tris: pos.length / 9 };
}

