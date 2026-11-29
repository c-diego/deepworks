import * as THREE from 'three';
import { buildField, updateFieldAround, marchChunk, CHUNK, NCX, NCY, NCZ } from './mesher';
import { ORE_BASE, ORE_COUNT, PATH_SEGMENTS } from './voxel';
import {
  VoxelWorld, VX, VY, VZ, SURFACE_Y, AIR, isOre, mulberry32, type WorldKind, type Portal,
} from './voxel';
import { ORES } from './config';

export interface Renderer3D {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  resize(w: number, h: number): void;
  build(world: VoxelWorld): void;
  setMode(kind: WorldKind): void;
  setLamp(on: boolean): void;
  setPixelRatio(r: number): void;
  setBrightness(v: number): void;
  removeBlock(world: VoxelWorld, x: number, y: number, z: number): void;
  setCrack(x: number, y: number, z: number, progress: number): void;
  clearCrack(): void;
  addBlock(level: VoxelWorld, x: number, y: number, z: number, t: number): void;
  setBlocksBatch(level: VoxelWorld, cells: { x: number; y: number; z: number }[], t: number): void;
  removeBlocksBatch(level: VoxelWorld, cells: { x: number; y: number; z: number }[]): void;
  spawnDebris(x: number, y: number, z: number, color: number, count?: number, size?: number): void;
  spawnDust(x: number, y: number, z: number, scale?: number): void;
  setPortals(portals: Portal[]): void;
  placeLadder(x: number, y: number, z: number, axis: 'x' | 'z'): void;
  placeSupport(x: number, y0: number, z: number, y1: number): void;
  placeTorch(x: number, y: number, z: number): void;
  clearBuilds(): void;
  shake(amp: number): void;
  collapseFx(x: number, y: number, z: number): void;
  render(dt: number, mining: boolean, moving: boolean): void;
}

export const CAMPFIRE = { x: 25.3, z: 22.3 };

const ROCK_COLORS = [0x7d5c3c, 0x5f6a72, 0x6b5560, 0x15151a];

/** colisores cil?ndricos de ?rvores e pedras (usados pela f?sica) */
export const propColliders: { x: number; z: number; r: number }[] = [];

/* ---------------------------------------------------------------- texturas */

function crackTexture(stage: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.strokeStyle = 'rgba(0,0,0,0.9)';
  g.lineWidth = 2;
  const rnd = mulberry32(stage * 991 + 13);
  const lines = 2 + stage * 4;
  for (let i = 0; i < lines; i++) {
    let x = 32 + (rnd() - 0.5) * 10;
    let y = 32 + (rnd() - 0.5) * 10;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 3; s++) {
      x += (rnd() - 0.5) * 30;
      y += (rnd() - 0.5) * 30;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  return t;
}

/* ---------------------------------------------------------------- renderer */

function blockTexture(opts: {
  base: string;
  dark: string;
  light: string;
  seed: number;
  ore?: { color: string; core: string; rim: string };
}) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const rnd = mulberry32(opts.seed);

  g.fillStyle = opts.base;
  g.fillRect(0, 0, S, S);

  // octave 1: manchas grandes (varia??o de larga escala)
  for (let i = 0; i < 70; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 45 + rnd() * 95;
    g.globalAlpha = 0.05 + rnd() * 0.08;
    g.fillStyle = rnd() < 0.5 ? opts.dark : opts.light;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.55 + rnd() * 0.8), rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }

  // octave 2: gr?o m?dio
  for (let i = 0; i < 1100; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 2.5 + rnd() * 11;
    g.globalAlpha = 0.06 + rnd() * 0.13;
    g.fillStyle = rnd() < 0.52 ? opts.dark : opts.light;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.6 + rnd() * 0.7), rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }

  // octave 3: gr?o fino
  for (let i = 0; i < 3200; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 0.6 + rnd() * 1.8;
    g.globalAlpha = 0.05 + rnd() * 0.14;
    g.fillStyle = rnd() < 0.5 ? opts.dark : opts.light;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  // rachaduras com borda iluminada
  for (let i = 0; i < 18; i++) {
    let x = rnd() * S;
    let y = rnd() * S;
    const pts: [number, number][] = [[x, y]];
    for (let k = 0; k < 4; k++) {
      x += (rnd() - 0.5) * 90;
      y += (rnd() - 0.5) * 90;
      pts.push([x, y]);
    }
    g.globalAlpha = 0.3;
    g.strokeStyle = opts.dark;
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]);
    g.stroke();

    g.globalAlpha = 0.16;
    g.strokeStyle = opts.light;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(pts[0][0] - 1.5, pts[0][1] - 1.5);
    for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0] - 1.5, pts[k][1] - 1.5);
    g.stroke();
  }
  g.globalAlpha = 1;

  // pedrinhas soltas
  for (let i = 0; i < 130; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 2 + rnd() * 4.5;
    g.globalAlpha = 0.22;
    g.fillStyle = opts.dark;
    g.beginPath(); g.ellipse(x, y, r, r * 0.8, rnd() * 3, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 0.3;
    g.fillStyle = opts.light;
    g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.35, r * 0.45, r * 0.35, 0, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createRenderer3D(world: VoxelWorld): Renderer3D {
  let starMesh: THREE.Points | null = null;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x232b3a);
  scene.fog = new THREE.Fog(0x1a2029, 12, 50);

  const camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.05, 300);
  camera.position.set(24.5, SURFACE_Y + 1.6, 31.5);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.domElement.id = 'game';
  renderer.domElement.style.position = 'fixed';
  renderer.domElement.style.inset = '0';
  document.body.insertBefore(renderer.domElement, document.body.firstChild);

  const sun = new THREE.DirectionalLight(0xffdca8, 1.6);
  sun.position.set(20, 50, 30);
  scene.add(sun);
  const hemi = new THREE.HemisphereLight(0xbcd0f0, 0x3a3228, 1.25);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0x7a8399, 0.75);
  scene.add(ambient);

  const moon = new THREE.DirectionalLight(0x9fb8e8, 0.55);
  moon.position.set(-40, 60, -30);
  scene.add(moon);

  const lamp = new THREE.PointLight(0xffc07a, 12, 22, 2);
  lamp.position.set(0, 0.1, 0);
  camera.add(lamp);
  scene.add(camera);

  /* -------- picareta em primeira pessoa -------- */

  const tool = new THREE.Group();
  const handleMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2c });
  const headMat = new THREE.MeshLambertMaterial({ color: 0x9aa7b5 });
  const brassMatT = new THREE.MeshLambertMaterial({ color: 0xc9a227 });
  const gripMat = new THREE.MeshLambertMaterial({ color: 0x3d2716 });

  // cabo de madeira com empunhadura de couro
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.66, 8), handleMat);
  handle.position.y = 0.33;
  tool.add(handle);
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.026, 8), gripMat);
    ring.position.y = 0.045 + i * 0.05;
    tool.add(ring);
  }
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), brassMatT);
  pommel.position.y = 0.005;
  tool.add(pommel);

  // luva de lat?o onde a cabe?a encaixa
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.033, 0.09, 8), brassMatT);
  collar.position.y = 0.60;
  tool.add(collar);

  // cabe?a curva da picareta: duas pontas afiadas
  const spikeGeo = new THREE.ConeGeometry(0.042, 0.30, 7);
  const left = new THREE.Mesh(spikeGeo, headMat);
  left.position.set(-0.13, 0.665, 0);
  left.rotation.z = Math.PI / 2 + 0.22;
  tool.add(left);
  const right = new THREE.Mesh(spikeGeo, headMat);
  right.position.set(0.13, 0.665, 0);
  right.rotation.z = -Math.PI / 2 - 0.22;
  tool.add(right);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.075), headMat);
  crown.position.y = 0.665;
  tool.add(crown);
  tool.scale.setScalar(0.5);
  tool.position.set(0.43, -0.30, -0.72);
  tool.rotation.set(-0.22, -0.18, -0.5);
  camera.add(tool);

  /* -------- blocos -------- */



  // textura ?nica de detalhe (tons de cinza) multiplicada pela cor do bloco
  const detailTex = blockTexture({ base: '#cfcfcf', dark: '#8b8b8b', light: '#f0f0f0', seed: 77 });
  const worldMaterial = new THREE.MeshLambertMaterial({
    map: detailTex,
    vertexColors: true,
    side: THREE.DoubleSide, // marching tets podem gerar tri?ngulo invertido em quinas
  });

  /* -------- malha por chunk (s? faces expostas) -------- */

  const chunkMeshes: (THREE.Mesh | null)[] = new Array(NCX * NCY * NCZ).fill(null);
  const chunkIndex = (cx: number, cy: number, cz: number) => (cy * NCZ + cz) * NCX + cx;

  function disposeChunk(i: number) {
    const m = chunkMeshes[i];
    if (!m) return;
    scene.remove(m);
    m.geometry.dispose();
    chunkMeshes[i] = null;
  }

  let field = new Float32Array(0);

  function buildChunk(level: VoxelWorld, cx: number, cy: number, cz: number) {
    if (cx < 0 || cy < 0 || cz < 0 || cx >= NCX || cy >= NCY || cz >= NCZ) return;
    const i = chunkIndex(cx, cy, cz);
    disposeChunk(i);
    const cg = marchChunk(field, level, cx, cy, cz);
    if (!cg) return;
    const mesh = new THREE.Mesh(cg.geometry, worldMaterial);
    mesh.frustumCulled = true;
    mesh.userData.center = new THREE.Vector3(
      cx * CHUNK + CHUNK / 2,
      cy * CHUNK + CHUNK / 2,
      cz * CHUNK + CHUNK / 2,
    );
    scene.add(mesh);
    chunkMeshes[i] = mesh;
  }

  function build(level: VoxelWorld) {
    crackWorld = level;
    levelRef = level;
    chunkQueue.clear();
    for (let i = 0; i < chunkMeshes.length; i++) disposeChunk(i);
    field = buildField(level);
    for (let cy = 0; cy < NCY; cy++) {
      for (let cz = 0; cz < NCZ; cz++) {
        for (let cx = 0; cx < NCX; cx++) buildChunk(level, cx, cy, cz);
      }
    }
  }

  // fila de chunks para remontar (or?amento por frame ? evita travar em desabamentos)
  const chunkQueue = new Set<string>();
  let levelRef: VoxelWorld | null = null;

  function queueAround(x: number, y: number, z: number) {
    const cx = Math.floor(x / CHUNK);
    const cy = Math.floor(y / CHUNK);
    const cz = Math.floor(z / CHUNK);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) chunkQueue.add((cx + dx) + ',' + (cy + dy) + ',' + (cz + dz));
      }
    }
  }

  function flushChunks() {
    if (!levelRef || !chunkQueue.size) return;
    const start = performance.now();
    for (const key of chunkQueue) {
      const [a2, b2, c2] = key.split(',').map(Number);
      chunkQueue.delete(key);
      buildChunk(levelRef, a2, b2, c2);
      if (performance.now() - start > 4.5) break;
    }
  }

  function rebuildAround(level: VoxelWorld, x: number, y: number, z: number) {
    const cx = Math.floor(x / CHUNK);
    const cy = Math.floor(y / CHUNK);
    const cz = Math.floor(z / CHUNK);
    queueAround(x, y, z);
  }

  function removeBlock(level: VoxelWorld, x: number, y: number, z: number) {
    const t = level.get(x, y, z);
    if (t === AIR) return;
    level.remove(x, y, z);
    updateFieldAround(field, level, x, y, z);
    rebuildAround(level, x, y, z);
  }

  /** remove v?rios blocos de uma vez e remonta s? os chunks afetados (evita travar) */
  function removeBlocksBatch(level: VoxelWorld, cells: { x: number; y: number; z: number }[]) {
    for (const c of cells) {
      if (level.get(c.x, c.y, c.z) === AIR) continue;
      level.remove(c.x, c.y, c.z);
      updateFieldAround(field, level, c.x, c.y, c.z);
      queueAround(c.x, c.y, c.z);
    }
  }

  /** coloca v?rios blocos de uma vez remontando cada chunk uma ?nica vez */
  function setBlocksBatch(level: VoxelWorld, cells: { x: number; y: number; z: number }[], t: number) {
    for (const c of cells) {
      if (!level.inBounds(c.x, c.y, c.z)) continue;
      if (level.get(c.x, c.y, c.z) !== AIR) continue;
      level.set(c.x, c.y, c.z, t);
      updateFieldAround(field, level, c.x, c.y, c.z);
      queueAround(c.x, c.y, c.z);
    }
  }

  /** coloca um bloco s?lido (entulho de desabamento) */
  function addBlock(level: VoxelWorld, x: number, y: number, z: number, t: number) {
    if (!level.inBounds(x, y, z)) return;
    if (level.get(x, y, z) !== AIR) return;
    level.set(x, y, z, t);
    updateFieldAround(field, level, x, y, z);
    rebuildAround(level, x, y, z);
  }

  /* -------- rachadura -------- */

  const crackTextures = [0, 1, 2, 3].map(crackTexture);
  const crackMat = new THREE.MeshBasicMaterial({
    map: crackTextures[0],
    transparent: true,
    depthWrite: false,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    color: 0xbfd4ff,
  });
  const crackMesh = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.02, 1.02), crackMat);
  crackMesh.visible = false;
  scene.add(crackMesh);

  let crackWorld: VoxelWorld | null = null;
  let crackProgress = 0;

  function setCrack(x: number, y: number, z: number, progress: number) {
    crackMesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    const stage = Math.min(3, Math.floor(progress * 4));
    crackMat.map = crackTextures[stage];
    crackMat.needsUpdate = true;
    // pulsa e cresce conforme quebra
    crackProgress = progress;
    const esc = 1.02 + progress * 0.05;
    crackMesh.scale.set(esc, esc, esc);
    // cor: min?rio brilha laranja, rocha frio
    const tipo = crackWorld ? crackWorld.get(x, y, z) : 0;
    crackMat.color.setHex(tipo >= ORE_BASE && tipo < ORE_BASE + ORE_COUNT ? 0xffa040 : 0xbfd4ff);
    crackMesh.visible = true;
  }
  function clearCrack() { crackMesh.visible = false; }

  /* -------- destroços -------- */

  const debrisGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  const debris: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number }[] = [];
  for (let i = 0; i < 54; i++) {
    const mesh = new THREE.Mesh(debrisGeo, new THREE.MeshLambertMaterial({ color: 0x7d5c3c }));
    mesh.visible = false;
    scene.add(mesh);
    debris.push({ mesh, vel: new THREE.Vector3(), life: 0 });
  }

  function spawnDebris(x: number, y: number, z: number, color: number, count = 6, size = 1) {
    let spawned = 0;
    for (const d of debris) {
      if (d.life > 0) continue;
      d.mesh.material = new THREE.MeshLambertMaterial({ color });
      d.mesh.position.set(x + 0.5 + (Math.random() - 0.5) * 0.6, y + 0.5 + Math.random() * 0.4, z + 0.5 + (Math.random() - 0.5) * 0.6);
      d.vel.set((Math.random() - 0.5) * 4, 1.4 + Math.random() * 3.4, (Math.random() - 0.5) * 4);
      d.mesh.visible = true;
      d.life = 1.3 + Math.random() * 1.0;
      d.mesh.scale.setScalar((0.7 + Math.random() * 1.5) * size);
      if (++spawned >= count) break;
    }
  }

  /* -------- portais -------- */

  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(190,240,255,0.95)');
    gr.addColorStop(0.3, 'rgba(90,180,255,0.45)');
    gr.addColorStop(0.65, 'rgba(50,120,220,0.14)');
    gr.addColorStop(1, 'rgba(40,90,200,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();

  const portalInside = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(128, 128, 4, 128, 128, 126);
    gr.addColorStop(0, '#2a6ea8');
    gr.addColorStop(0.35, '#12365c');
    gr.addColorStop(0.75, '#071426');
    gr.addColorStop(1, '#04080f');
    g.fillStyle = gr;
    g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(120,200,255,0.16)';
    g.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.arc(128, 128, 30 + i * 20, i * 1.1, i * 1.1 + 2.2);
      g.stroke();
    }
    return new THREE.CanvasTexture(c);
  })();

  /* -------- poeira (desabamentos) -------- */

  const dustPool: { sprite: THREE.Sprite; life: number; max: number; vel: THREE.Vector3; grow: number }[] = [];
  for (let i = 0; i < 26; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0x9c8b74, transparent: true, opacity: 0, depthWrite: false,
    }));
    sp.visible = false;
    scene.add(sp);
    dustPool.push({ sprite: sp, life: 0, max: 1, vel: new THREE.Vector3(), grow: 1 });
  }

  function spawnDust(x: number, y: number, z: number, scale = 1) {
    for (const d of dustPool) {
      if (d.life > 0) continue;
      d.sprite.position.set(
        x + (Math.random() - 0.5) * 1.3,
        y + (Math.random() - 0.5) * 0.8,
        z + (Math.random() - 0.5) * 1.3,
      );
      d.max = 0.9 + Math.random() * 0.9;
      d.life = d.max;
      d.grow = (2.0 + Math.random() * 2.4) * scale;
      d.vel.set((Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 0.55, (Math.random() - 0.5) * 0.8);
      d.sprite.scale.setScalar(0.7 * scale);
      d.sprite.visible = true;
      return;
    }
  }

  function updateDust(dt: number) {
    for (const d of dustPool) {
      if (d.life <= 0) continue;
      d.life -= dt;
      const k = 1 - d.life / d.max;
      d.sprite.position.addScaledVector(d.vel, dt);
      d.sprite.scale.setScalar(0.7 + k * d.grow);
      (d.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, (1 - k) * 0.5);
      if (d.life <= 0) d.sprite.visible = false;
    }
  }

  function collapseFx(x: number, y: number, z: number) {
    for (let i = 0; i < 11; i++) spawnDust(x, y, z, 1.5 + Math.random() * 0.9);
    shake(0.5);
  }

  function vortexTexture(inner: string, mid: string, outer: string, tint: string, square = false) {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(256, 256, 10, 256, 256, square ? 360 : 250);
    gr.addColorStop(0, inner);
    gr.addColorStop(0.45, mid);
    gr.addColorStop(0.82, outer);
    gr.addColorStop(1, square ? outer : '#000000');
    g.fillStyle = gr;
    if (square) {
      g.fillRect(0, 0, 512, 512);
    } else {
      g.beginPath(); g.arc(256, 256, 252, 0, Math.PI * 2); g.fill();
    }

    for (let arm = 0; arm < 5; arm++) {
      for (let t = 0; t < 120; t++) {
        const r = 14 + t * 2.0;
        const ang = t * 0.12 + arm * 1.256;
        const x = 256 + Math.cos(ang) * r;
        const y = 256 + Math.sin(ang) * r;
        g.fillStyle = tint;
        g.globalAlpha = 0.35 * (1 - t / 120);
        g.beginPath();
        g.arc(x, y, 9 * (1 - t / 150), 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /** gal?xia espiral alaranjada: n?cleo brilhante, bra?os de poeira e estrelas */
  function galaxyTexture(tint: 'orange' | 'blue' = 'orange') {
    const S = 1024;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    const cx = S / 2, cy = S / 2;
    const R = S * 0.47;
    const rnd = mulberry32(20771);

    // fundo: disco escuro (o "buraco") com borda suave
    const base = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    base.addColorStop(0.0, 'rgba(30,10,2,0.97)');
    base.addColorStop(0.55, 'rgba(20,7,2,0.95)');
    base.addColorStop(0.82, 'rgba(10,3,1,0.72)');
    base.addColorStop(0.93, 'rgba(6,2,1,0.28)');
    base.addColorStop(1.0, 'rgba(0,0,0,0)');
    g.fillStyle = base;
    g.beginPath(); g.ellipse(cx, cy, R, R * 0.96, 0, 0, Math.PI * 2); g.fill();

    // brilho difuso externo
    const halo = g.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
    halo.addColorStop(0, 'rgba(255,170,80,0.10)');
    halo.addColorStop(0.55, 'rgba(255,130,50,0.07)');
    halo.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = halo;
    g.beginPath(); g.ellipse(cx, cy, R, R * 0.96, 0, 0, Math.PI * 2); g.fill();

    // poeira entre os bra?os (bem fraca)
    for (let i = 0; i < 2600; i++) {
      const t = Math.pow(rnd(), 0.5);
      const ang = rnd() * Math.PI * 2;
      const rad = R * 0.08 + t * R * 0.86;
      const x = cx + Math.cos(ang) * rad;
      const y = cy + Math.sin(ang) * rad * 0.95;
      g.globalAlpha = 0.05 + rnd() * 0.1;
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,180,110,1)' : 'rgba(180,80,30,1)';
      g.fillRect(x, y, 1.4, 1.4);
    }
    g.globalAlpha = 1;

    // bra?os espirais
    const arms = 2;
    const turns = 1.45;
    const rMin = R * 0.05, rMax = R * 0.9;
    const palette: [number, string][] = [
      [0.18, '#fff7e2'],
      [0.38, '#ffe0ae'],
      [0.58, '#ffc078'],
      [0.78, '#f79a45'],
      [1.0, '#cf6d24'],
    ];
    for (let a = 0; a < arms; a++) {
      const off = (a / arms) * Math.PI * 2 + 0.4;
      for (let i = 0; i < 5200; i++) {
        const t = Math.pow(rnd(), 0.55);
        const spread = (rnd() - 0.5) * (0.5 + 0.9 * (1 - t));
        const ang = off + t * turns * Math.PI * 2 + spread * 0.55;
        const rad = rMin * Math.pow(rMax / rMin, t) * (1 + (rnd() - 0.5) * 0.16);
        const x = cx + Math.cos(ang) * rad;
        const y = cy + Math.sin(ang) * rad * 0.95;
        let col = palette[palette.length - 1][1];
        for (const [lim, cc] of palette) { if (t <= lim) { col = cc; break; } }
        const hot = rnd();
        if (hot > 0.985) { g.fillStyle = 'rgba(255,120,60,0.95)'; }
        else if (hot > 0.955) { g.fillStyle = 'rgba(255,255,240,0.95)'; }
        else { g.fillStyle = col; }
        g.globalAlpha = 0.35 + rnd() * 0.6;
        const sz = 0.9 + rnd() * 1.9;
        g.fillRect(x, y, sz, sz);
      }
    }
    g.globalAlpha = 1;

    // n?cleo alongado (o bojo da gal?xia)
    g.save();
    g.translate(cx, cy);
    g.scale(1, 0.66);
    const core = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.36);
    core.addColorStop(0.0, 'rgba(255,255,248,0.98)');
    core.addColorStop(0.16, 'rgba(255,246,215,0.95)');
    core.addColorStop(0.36, 'rgba(255,214,150,0.75)');
    core.addColorStop(0.62, 'rgba(255,168,86,0.32)');
    core.addColorStop(1.0, 'rgba(255,140,60,0)');
    g.fillStyle = core;
    g.beginPath(); g.arc(0, 0, R * 0.36, 0, Math.PI * 2); g.fill();
    g.restore();

    // estrelas soltas por cima
    for (let i = 0; i < 700; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = rnd() * R * 0.95;
      const x = cx + Math.cos(ang) * rad;
      const y = cy + Math.sin(ang) * rad * 0.95;
      g.globalAlpha = 0.25 + rnd() * 0.6;
      g.fillStyle = rnd() < 0.2 ? 'rgba(255,150,90,1)' : 'rgba(255,240,215,1)';
      const sz = 0.7 + rnd() * 1.3;
      g.fillRect(x, y, sz, sz);
    }
    g.globalAlpha = 1;

    if (tint === 'blue') {
      const c2 = document.createElement('canvas');
      c2.width = c2.height = S;
      const g2 = c2.getContext('2d')!;
      g2.filter = 'hue-rotate(196deg) saturate(1.15) brightness(1.06)';
      g2.drawImage(c, 0, 0);
      const t3 = new THREE.CanvasTexture(c2);
      t3.colorSpace = THREE.SRGBColorSpace;
      t3.anisotropy = 4;
      return t3;
    }
    const t2 = new THREE.CanvasTexture(c);
    t2.colorSpace = THREE.SRGBColorSpace;
    t2.anisotropy = 4;
    return t2;
  }

  const beamTex = (() => {
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.14)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 8, 128);
    return new THREE.CanvasTexture(c);
  })();

  const orangeWallTex = galaxyTexture('orange');
  const blueOrbTex = galaxyTexture('blue');
  const orangeOrbTex = galaxyTexture('orange');
  const purpleDiscTex = vortexTexture('#e6c8ff', '#8b3fd4', '#2a0f4a', 'rgba(220,170,255,0.9)');

  let portalGroup = new THREE.Group();
  scene.add(portalGroup);

  function addBox(g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    box.position.set(x, y, z);
    g.add(box);
  }

  function setPortals(portals: Portal[]) {
    scene.remove(portalGroup);
    portalGroup = new THREE.Group();
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0x4b4a52 });

    for (const p of portals) {
      const g = new THREE.Group();
      g.position.set(p.x + 0.5, p.y, p.z + 0.5);
      g.rotation.y = 0; // portal fixo no mundo, n?o segue a c?mera

      const estilo = p.kind === 'down' ? (modeKind === 'surface' ? 'wall' : 'vortex') : 'orb';

      if (estilo === 'wall') {
        // parede m?stica roxa (entrada da mina)
        const tex = orangeWallTex.clone();
        tex.needsUpdate = true;
        tex.center.set(0.5, 0.5);
        const plane = new THREE.Mesh(
          new THREE.PlaneGeometry(5.2, 5.0),
          new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.96, depthWrite: false, side: THREE.DoubleSide }),
        );
        plane.position.set(0, 2.48, -0.95);
        g.add(plane);


        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: 0xff9a3c, transparent: true, opacity: 0.34,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        glow.scale.set(4.8, 5.6, 1);
        glow.position.set(0, 2.48, -1.15);
        g.add(glow);

        const light = new THREE.PointLight(0xff8a2a, 14, 13, 2);
        light.position.set(0, 2.4, -0.45);
        g.add(light);

        // part?culas do v?rtice girando em volta e dentro do portal
        const N = 190;
        const ppos = new Float32Array(N * 3);
        const pmeta: { r: number; a: number; z: number; sp: number; k: number }[] = [];
        const prnd = mulberry32(9187);
        for (let i = 0; i < N; i++) {
          const r = 0.35 + Math.pow(prnd(), 0.32) * 2.85;
          pmeta.push({
            r,
            a: prnd() * Math.PI * 2,
            z: (prnd() - 0.5) * 0.85,
            sp: (0.35 + prnd() * 1.1) * (0.5 + 1.5 / (r + 0.6)),
            k: prnd() * 6.28,
          });
        }
        const pgeo = new THREE.BufferGeometry();
        pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
        const pmatP = new THREE.PointsMaterial({
          map: glowTex, color: 0xffc078, size: 0.26, transparent: true, opacity: 0.85,
          depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
        });
        const parts = new THREE.Points(pgeo, pmatP);
        parts.position.set(0, 2.48, -0.5);
        parts.frustumCulled = false;
        g.add(parts);

        g.userData = { style: 'wall', tex, glow, phase: Math.random() * 6.28, parts, pmeta };
      } else if (estilo === 'vortex') {
        // portal de descida: v?rtice ?mbar com arco de pedra
        const tex = purpleDiscTex.clone();
        tex.needsUpdate = true;
        tex.center.set(0.5, 0.5);
        const disc = new THREE.Mesh(
          new THREE.CircleGeometry(1.15, 36),
          new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.97, depthWrite: false, side: THREE.DoubleSide }),
        );
        disc.position.y = 1.35;
        g.add(disc);

        addBox(g, 0.4, 3.1, 0.6, -1.45, 1.55, 0, stoneMat);
        addBox(g, 0.4, 3.1, 0.6, 1.45, 1.55, 0, stoneMat);
        addBox(g, 3.3, 0.42, 0.65, 0, 3.0, 0, stoneMat);
        addBox(g, 2.4, 0.35, 0.55, 0, 3.35, 0, stoneMat);

        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: 0xa855f7, transparent: true, opacity: 0.42,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        glow.scale.set(4.6, 4.6, 1);
        glow.position.set(0, 1.35, -0.25);
        g.add(glow);

        const light = new THREE.PointLight(0xa855f7, 12, 11, 2);
        light.position.set(0, 1.6, 0.5);
        g.add(light);

        // feixe vertical que atravessa a rocha: guia at? a descida
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.3, 14, 12, 1, true),
          new THREE.MeshBasicMaterial({
            map: beamTex, color: 0x9d63ff, transparent: true, opacity: 0.13,
            depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide, fog: false,
          }),
        );
        beam.position.y = 7;

        // marcador que aparece atrav?s da rocha
        const beacon = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: 0xb47bff, transparent: true, opacity: 0.5,
          depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        }));
        beacon.scale.set(1.5, 1.5, 1);
        beacon.position.set(0, 1.9, 0);
        beacon.renderOrder = 7;
        g.add(beacon);
        beam.renderOrder = 6;
        // (beacon adicionado abaixo)
        g.add(beam);

        g.userData = { style: 'vortex', tex, glow, phase: Math.random() * 6.28, beam };
      } else {
        // orbe 360: portal de volta (azul) e sa?da natural (laranja)
        const azul = p.kind === 'return';
        const col = azul ? 0x63c2ff : 0xff9a3c;
        const tex = (azul ? blueOrbTex : orangeOrbTex).clone();
        tex.needsUpdate = true;
        tex.center.set(0.5, 0.5);

        const core = new THREE.Group();
        core.position.y = 1.15;
        for (let i = 0; i < 3; i++) {
          const disc = new THREE.Mesh(
            new THREE.PlaneGeometry(2.45, 2.45),
            new THREE.MeshBasicMaterial({
              map: tex, transparent: true, opacity: azul ? 0.42 : 0.52, depthWrite: false,
              blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
            }),
          );
          disc.rotation.y = (i / 3) * Math.PI;
          core.add(disc);
        }
        g.add(core);

        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: col, transparent: true, opacity: 0.26,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        glow.scale.set(3.6, 3.6, 1);
        glow.position.set(0, 1.15, 0);
        g.add(glow);

        const light = new THREE.PointLight(col, 9, 11, 2);
        light.position.set(0, 1.3, 0);
        g.add(light);

        // part?culas em casca esf?rica (vis?vel de qualquer ?ngulo)
        const N = 210;
        const ppos = new Float32Array(N * 3);
        const pmeta: { r: number; a: number; y: number; sp: number; k: number }[] = [];
        const prnd = mulberry32(azul ? 7311 : 1733);
        for (let i = 0; i < N; i++) {
          pmeta.push({
            r: 0.5 + Math.pow(prnd(), 0.4) * 1.35,
            a: prnd() * Math.PI * 2,
            y: (prnd() - 0.5) * 1.7,
            sp: (0.5 + prnd() * 1.4) * (0.6 + 1.2 / (0.6 + prnd() * 1.4)),
            k: prnd() * 6.28,
          });
        }
        const pgeo = new THREE.BufferGeometry();
        pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
        const parts = new THREE.Points(pgeo, new THREE.PointsMaterial({
          map: glowTex, color: azul ? 0x8fd0ff : 0xffc078, size: azul ? 0.18 : 0.14, transparent: true,
          opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
        }));
        parts.position.y = 1.15;
        parts.frustumCulled = false;
        g.add(parts);

        g.userData = { style: 'orb', tex, glow, phase: Math.random() * 6.28, core, parts, pmeta };
      }

      portalGroup.add(g);
    }
    scene.add(portalGroup);
  }

  /* -------- c?u (ilus?o de horizonte) -------- */

  const skyTex = (() => {
    const W = 1024, H = 512;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;

    const grad = g.createLinearGradient(0, 0, 0, 320);
    grad.addColorStop(0, '#03050c');
    grad.addColorStop(0.4, '#060c18');
    grad.addColorStop(0.7, '#0a1424');
    grad.addColorStop(0.9, '#122036');
    grad.addColorStop(1, '#060a12');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, 320);

    // via l?ctea difusa
    const mw = g.createLinearGradient(0, 0, W, 320);
    mw.addColorStop(0, 'rgba(140,170,235,0)');
    mw.addColorStop(0.4, 'rgba(150,180,240,0.07)');
    mw.addColorStop(0.65, 'rgba(170,195,245,0.12)');
    mw.addColorStop(1, 'rgba(140,170,235,0)');
    g.fillStyle = mw;
    g.beginPath();
    g.moveTo(0, 40);
    g.bezierCurveTo(320, 110, 700, 180, W, 120);
    g.lineTo(W, 230);
    g.bezierCurveTo(700, 260, 320, 190, 0, 120);
    g.closePath();
    g.fill();

    // silhuetas distantes
    g.fillStyle = '#070d18';
    g.beginPath(); g.moveTo(0, 320);
    for (let x = 0; x <= W; x += 32) {
      g.lineTo(x, 288 + Math.sin(x * 0.008) * 26 + Math.sin(x * 0.021 + 2) * 13);
    }
    g.lineTo(W, 320); g.closePath(); g.fill();

    g.fillStyle = '#04070f';
    g.beginPath(); g.moveTo(0, 336);
    for (let x = 0; x <= W; x += 22) {
      g.lineTo(x, 314 + Math.sin(x * 0.014 + 1) * 14 + Math.sin(x * 0.033) * 7);
    }
    g.lineTo(W, 336); g.closePath(); g.fill();

    g.fillStyle = '#010205';
    g.fillRect(0, 320, W, H - 320);

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();

  // ch?o de horizonte: continua o mundo para al?m dos 48x48, para n?o
  // aparecer o corte do terreno quando o jogador olha para a borda
  const horizonFloor = new THREE.Mesh(
    new THREE.CircleGeometry(230, 72),
    new THREE.MeshBasicMaterial({ color: 0x1a2417, fog: true }),
  );
  horizonFloor.rotation.x = -Math.PI / 2;
  horizonFloor.position.set(24, SURFACE_Y - 2.6, 24);
  scene.add(horizonFloor);

  const skyMesh = new THREE.Mesh(
    new THREE.SphereGeometry(240, 32, 16),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  skyMesh.position.set(24, SURFACE_Y - 26, 24);
  scene.add(skyMesh);

  // estrelas como pontos 3D: sem distor??o de proje??o no z?nite
  {
    const N = 2200;
    const pos = new Float32Array(N * 3);
    const rndS = mulberry32(9871);
    const cx = 24, cy = SURFACE_Y - 26, cz = 24;
    for (let i = 0; i < N; i++) {
      const u = rndS() * 2 - 1;
      const theta = rndS() * Math.PI * 2;
      const r = 215;
      const s2 = Math.sqrt(1 - u * u);
      let y = u;
      if (y < -0.05) y = -y * 0.6; // concentra acima do horizonte
      pos[i * 3] = cx + Math.cos(theta) * s2 * r;
      pos[i * 3 + 1] = cy + y * r * 0.9 + 30;
      pos[i * 3 + 2] = cz + Math.sin(theta) * s2 * r;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const sm = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 1.7,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      fog: false,
    });
    const starField = new THREE.Points(sg, sm);
    starField.frustumCulled = false;
    scene.add(starField);
    starMesh = starField;
  }

  // lua
  const moonTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const halo = g.createRadialGradient(64, 64, 20, 64, 64, 64);
    halo.addColorStop(0, 'rgba(230,240,255,0.75)');
    halo.addColorStop(0.55, 'rgba(180,205,255,0.18)');
    halo.addColorStop(1, 'rgba(150,180,240,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#eef3ff';
    g.beginPath(); g.arc(64, 64, 22, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(170,185,215,0.45)';
    g.beginPath(); g.arc(58, 58, 6, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(70, 70, 4, 0, Math.PI * 2); g.fill();
    return new THREE.CanvasTexture(c);
  })();
  const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: moonTex, transparent: true, depthWrite: false, fog: false,
  }));
  moonSprite.scale.set(58, 58, 1);
  moonSprite.position.set(24 + 110, SURFACE_Y + 96, 24 - 150);
  scene.add(moonSprite);

  /* -------- vila -------- */

  const village = new THREE.Group();
  scene.add(village);

  const matWood = new THREE.MeshLambertMaterial({ color: 0x6b4a2c });
  const matWoodDark = new THREE.MeshLambertMaterial({ color: 0x4a3320 });
  const matIron = new THREE.MeshLambertMaterial({ color: 0x5a626b });
  const matBrass = new THREE.MeshLambertMaterial({ color: 0xb8912f });
  const matCanvas = new THREE.MeshLambertMaterial({ color: 0xc9b58a });
  const matStone = new THREE.MeshLambertMaterial({ color: 0x6d6a64 });

  function mesh(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, group = village) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  }

  /* -------- constru??es -------- */

  function plankTexture(base: string, dark: string, light: string, seed: number) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d')!;
    const rnd = mulberry32(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 256);
    // t?buas horizontais
    for (let i = 0; i < 9; i++) {
      const y = i * 28 + 1;
      g.globalAlpha = 0.5;
      g.fillStyle = i % 2 ? dark : light;
      g.fillRect(0, y, 256, 1.5);
      g.globalAlpha = 0.12;
      g.fillRect(0, y + 2, 256, 3);
      // n?s da madeira
      for (let k = 0; k < 3; k++) {
        const kx = rnd() * 256;
        const ky = y + 6 + rnd() * 18;
        g.globalAlpha = 0.16;
        g.fillStyle = dark;
        g.beginPath();
        g.ellipse(kx, ky, 3 + rnd() * 5, 1.6 + rnd() * 2, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  }

  const matPlank = new THREE.MeshLambertMaterial({
    map: plankTexture('#8a6440', '#5a4028', '#a87d55', 41),
  });
  const matPlankDark = new THREE.MeshLambertMaterial({
    map: plankTexture('#5f4630', '#3a2a1c', '#7a5c3c', 43),
  });
  const matWallStone = new THREE.MeshLambertMaterial({
    map: blockTexture({ base: '#b8b8b8', dark: '#7a7a7a', light: '#dedede', seed: 51 }),
  });
  const matWin = new THREE.MeshBasicMaterial({ color: 0xffc46a });

  /** casa oca: paredes, v?o de porta, piso e telhado ? d? para entrar */
  function building(
    x: number, z: number, w: number, d: number, h: number,
    wall: THREE.Material, roof: THREE.Material,
  ) {
    const t = 0.3;
    const F = SURFACE_Y + 0.55;      // topo do piso (altura em que o player v? o ch?o)
    const dw = 1.7;

    // funda??o de pedra: topo em SURFACE_Y + 0.36 (sem tocar o piso)
    mesh(w + 0.7, 0.36, d + 0.7, x, SURFACE_Y + 0.18, z, matStone);
    // piso de t?buas apoiado na funda??o, topo em F
    mesh(w - 0.06, F - (SURFACE_Y + 0.36), d - 0.06, x, (F + SURFACE_Y + 0.36) / 2, z, matPlankDark);

    // parede dos fundos
    mesh(w, h, t, x, F + h / 2, z - d / 2 + t / 2, wall);
    // laterais
    mesh(t, h, d, x - w / 2 + t / 2, F + h / 2, z, wall);
    mesh(t, h, d, x + w / 2 - t / 2, F + h / 2, z, wall);

    // frente com v?o de porta (porta com 2,1 de altura)
    const sw = (w - dw) / 2;
    mesh(sw, h, t, x - dw / 2 - sw / 2, F + h / 2, z + d / 2 - t / 2, wall);
    mesh(sw, h, t, x + dw / 2 + sw / 2, F + h / 2, z + d / 2 - t / 2, wall);
    mesh(dw, h - 2.1, t, x, F + 2.1 + (h - 2.1) / 2, z + d / 2 - t / 2, wall);

    // vigas de canto salientes
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        mesh(0.4, h + 0.12, 0.4, x + sx * (w / 2 - 0.05), F + h / 2, z + sz * (d / 2 - 0.05), matPlankDark);
      }
    }
    // cinta superior
    mesh(w + 0.44, 0.26, d + 0.44, x, F + h + 0.02, z, matPlankDark);

    // telhado de duas ?guas (a ?gua da frente desce para fora)
    const slope = 0.42;
    const rl = Math.hypot(d / 2 + 0.7, 1.2);
    for (const side of [-1, 1]) {
      const r = mesh(w + 1.0, 0.26, rl + 0.15, x, F + h + 0.62, z + side * (d / 4 + 0.24), roof);
      r.rotation.x = side * slope;
    }
    // cumeeira
    mesh(w + 1.16, 0.22, 0.46, x, F + h + 1.32, z, matBrass);

    // janelas laterais
    for (const sx of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.62), matWin);
      win.position.set(x + sx * (w / 2 + 0.035), F + h * 0.6, z);
      win.rotation.y = sx * Math.PI / 2;
      village.add(win);
    }

    // lampi?o interno
    const wl = new THREE.PointLight(0xffb75e, 17, 10, 2);
    wl.position.set(x, F + h * 0.72, z + d * 0.1);
    village.add(wl);
  }

  const crate = (x: number, y: number, z: number, s2 = 0.55) =>
    mesh(s2, s2, s2, x, y + s2 / 2, z, matPlank);
  const barrelAt = (x: number, y: number, z: number) => {
    const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.7, 10), matPlankDark);
    b2.position.set(x, y + 0.35, z);
    village.add(b2);
  };

  const F = SURFACE_Y + 0.55;   // topo do piso

  /* ---------------- PR?DIO ?NICO: dep?sito, venda e bancada ---------------- */
  const house = new THREE.Group();
  house.position.set(19, 0, 28);
  village.add(house);
  const houseStart = village.children.length;

  building(19, 28, 12, 7, 3.3, matPlank, matIron);

  // piso: tapete de t?buas mais claro no centro
  mesh(9.6, 0.02, 4.6, 19, F + 0.012, 28, matWood);

  // --- DEP?SITO (ala oeste): balc?o, caixotes, balan?a ---
  mesh(3.0, 0.78, 0.9, 15.6, F + 0.39, 26.0, matWood);
  mesh(3.15, 0.1, 1.0, 15.6, F + 0.83, 26.0, matBrass);
  crate(14.2, F, 30.2);
  crate(15.1, F, 30.4, 0.45);
  crate(14.6, F + 0.55, 30.3, 0.4);
  barrelAt(13.8, F, 26.2);
  barrelAt(13.8, F, 27.0);
  // placas suspensas das tr?s esta??es
  const stationSign = (txt: string, sx: number, sy: number, w2: number) => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#241b12'; g.fillRect(0, 0, 256, 64);
    g.strokeStyle = '#c9a227'; g.lineWidth = 4; g.strokeRect(4, 4, 248, 56);
    g.fillStyle = '#f0d489';
    g.font = 'bold 28px Georgia';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt, 128, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const pl3 = new THREE.Mesh(new THREE.PlaneGeometry(w2, w2 / 4), new THREE.MeshBasicMaterial({ map: tex }));
    pl3.position.set(sx, sy, 24.82);
    village.add(pl3);
  };
  stationSign('DEPÓSITO', 15.6, F + 2.3, 2.0);
  stationSign('BANCADA', 19, F + 2.62, 1.9);
  stationSign('VENDA', 22.4, F + 2.3, 1.6);

  // --- VENDA (ala leste): balc?o de min?rios e caixa ---
  mesh(3.0, 0.9, 0.9, 22.4, F + 0.45, 26.0, matWood);
  mesh(3.15, 0.1, 1.0, 22.4, F + 0.95, 26.0, matBrass);
  {
    const cores = [0x35353d, 0xb87333, 0x7e8892, 0xc9a227, 0x3fa8a0, 0x8b5cf6];
    for (let i = 0; i < 6; i++) {
      const mm = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.17, 0),
        new THREE.MeshLambertMaterial({ color: cores[i], emissive: cores[i], emissiveIntensity: 0.35 }),
      );
      mm.position.set(21.2 + i * 0.48, F + 1.09, 26.0);
      village.add(mm);
    }
  }
  // balan?a / caixa registradora
  {
    const cx = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.5), matIron);
    cx.position.set(23.6, F + 1.2, 26.1);
    village.add(cx);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.45), matBrass);
    top.position.set(23.6, F + 1.43, 26.1);
    village.add(top);
  }
  // prateleira de amostras na parede
  mesh(3.4, 0.12, 0.42, 22.4, F + 1.85, 24.9, matWood);
  {

  }

  // --- BANCADA DE MELHORIA (fundo, centro) ---
  mesh(2.6, 0.8, 1.0, 19, F + 0.4, 25.3, matWood);
  mesh(2.75, 0.12, 1.1, 19, F + 0.86, 25.3, matIron);
  // bigorna sobre a bancada
  {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.34), matPlankDark);
    base.position.set(19.9, F + 1.1, 25.2);
    village.add(base);
    const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.28, 0.32), matIron);
    anvil.position.set(19.9, F + 1.42, 25.2);
    village.add(anvil);
  }
  // ferramentas penduradas
  for (let i = 0; i < 4; i++) {
    const tl2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.05), matIron);
    tl2.position.set(17.9 + i * 0.5, F + 1.5, 24.85);
    tl2.rotation.z = 0.1 * (i - 1.5);
    village.add(tl2);
  }
  // engrenagem e roldana na parede
  const gear2 = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.09, 6, 14), matBrass);
  gear2.position.set(20.75, F + 1.72, 24.88);
  village.add(gear2);
  // forja acesa no canto
  {
    const forge = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.95, 1.0), matStone);
    forge.position.set(13.9, F + 0.475, 24.9);
    village.add(forge);
    const fogo = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), new THREE.MeshBasicMaterial({ color: 0xff7a2a }));
    fogo.position.set(13.9, F + 0.62, 25.42);
    village.add(fogo);
    const fl2 = new THREE.PointLight(0xff7a2a, 5, 5.5, 2);
    fl2.position.set(13.9, F + 0.9, 25.6);
    village.add(fl2);
  }

  // dois lampi?es internos (o building() j? cria um no centro)
  {
    const l2 = new THREE.PointLight(0xffb75e, 14, 9, 2);
    l2.position.set(15.4, F + 2.4, 29.5);
    village.add(l2);
    const l3 = new THREE.PointLight(0xffb75e, 14, 9, 2);
    l3.position.set(22.6, F + 2.4, 29.5);
    village.add(l3);
  }

  // placa na porta
  {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 96;
    const g = c.getContext('2d')!;
    g.fillStyle = '#241b12'; g.fillRect(0, 0, 512, 96);
    g.strokeStyle = '#c9a227'; g.lineWidth = 5; g.strokeRect(6, 6, 500, 84);
    g.fillStyle = '#f0d489';
    g.font = 'bold 44px Georgia';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('CASA DA MINA', 256, 52);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign2 = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.56), new THREE.MeshBasicMaterial({ map: tex }));
    sign2.position.set(19, F + 2.75, 31.53);
    village.add(sign2);
  }

  // gira a casa inteira 90 graus: a porta passa a dar para leste
  for (const child of village.children.slice(houseStart)) house.attach(child);
  house.rotation.y = Math.PI / 2;
  // posi??o final da casa (o piv? ? o centro do pr?dio)
  house.position.set(12.2, 0, 24.6);

  /* -------- lenha: cepo, machado e pilha -------- */

  (() => {
    const cx = 35.3, cz = 30.5;
    const by = world.surfaceYAt(Math.floor(cx), Math.floor(cz)) + 1;
    const g = new THREE.Group();
    g.position.set(cx, by, cz);
    village.add(g);

    const barkMat = new THREE.MeshLambertMaterial({ color: 0x5a3d24 });
    const cutMat = new THREE.MeshLambertMaterial({
      color: 0xb98f5c,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const handleMat2 = new THREE.MeshLambertMaterial({ map: plankTexture('#8a6134', '#4a3016', '#b98a4e', 55) });
    const steelMat2 = new THREE.MeshLambertMaterial({ color: 0xa7b4c2 });
    const axeRed = new THREE.MeshLambertMaterial({ color: 0x8e2b1f });

    // cepo de corte
    const block = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.39, 0.62, 11), barkMat);
    block.position.y = 0.31;
    g.add(block);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.365, 0.365, 0.05, 11), cutMat);
    top.position.y = 0.63;
    g.add(top);
    // lascas no ch?o
    for (let i = 0; i < 7; i++) {
      const chip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.05), cutMat);
      const a = Math.random() * 6.28, r = 0.45 + Math.random() * 0.5;
      chip.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
      chip.rotation.y = Math.random() * 3;
      g.add(chip);
    }

    // machado fincado no cepo, inclinado como quem acabou de golpear
    const axe = new THREE.Group();
    axe.position.set(0.02, 0.665, 0.02);
    axe.rotation.y = 0.45;
    axe.rotation.z = -0.52;   // inclina o cabo para o lado, gume dentro da madeira

    // cabo subindo a partir da cabe?a
    const handle2 = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.042, 1.08, 6), handleMat2);
    handle2.position.set(0, 0.56, 0);
    axe.add(handle2);

    // empunhadura escura na ponta
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.3, 6), new THREE.MeshLambertMaterial({ color: 0x2b2118 }));
    grip.position.set(0, 0.93, 0);
    axe.add(grip);

    // corpo do machado
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.11), axeRed);
    head.position.set(0, 0.1, 0);
    axe.add(head);

    // gume em cunha, enterrado no cepo
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.045), steelMat2);
    blade.position.set(0.11, 0.02, 0);
    blade.rotation.z = -0.18;
    axe.add(blade);

    // refor?o do olho
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.09), axeRed);
    back.position.set(-0.13, 0.1, 0);
    axe.add(back);

    g.add(axe);

    // pilha de lenha cortada
    const rows = [
      { n: 3, y: 0.17 },
      { n: 2, y: 0.46 },
      { n: 1, y: 0.75 },
    ];
    for (const row of rows) {
      for (let i = 0; i < row.n; i++) {
        const zz = -0.34 + i * 0.34 + (row.n === 2 ? 0.17 : 0) + (row.n === 1 ? 0.34 : 0);
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.2, 9), barkMat);
        log.position.set(1.15, row.y, zz);
        log.rotation.z = Math.PI / 2;
        g.add(log);
        for (const sgn of [-1, 1]) {
          const face = new THREE.Mesh(new THREE.CircleGeometry(0.155, 9), cutMat);
          face.position.set(1.15 + sgn * 0.607, row.y, zz);
          face.rotation.y = sgn * Math.PI / 2;
          g.add(face);
        }
      }
    }
    // dois troncos soltos
    for (let i = 0; i < 2; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.95, 8), barkMat);
      log.position.set(1.0 + i * 0.1, 0.14, 0.95 + i * 0.3);
      log.rotation.set(0, 0.25 + i * 0.3, Math.PI / 2);
      g.add(log);
    }

    propColliders.push({ x: cx, z: cz, r: 0.5 });
    propColliders.push({ x: cx + 1.15, z: cz, r: 0.95 });
  })();

  /* -------- entrada da mina -------- */

  const entrance = new THREE.Group();
  scene.add(entrance);
  const torchLights: THREE.PointLight[] = [];

  (() => {
    const ex = 39, ez = 22.25;
    const timber = new THREE.MeshLambertMaterial({ color: 0x5a4028 });
    const timberDark = new THREE.MeshLambertMaterial({ color: 0x3a2a1c });

    const put = (
      w: number, h: number, d: number,
      x: number, y: number, z: number,
      mat: THREE.Material, rz = 0, ry = 0,
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.z = rz;
      m.rotation.y = ry;
      entrance.add(m);
      return m;
    };

    // quadro de madeira do t?nel (estilo adit)
    put(0.36, 4.9, 0.44, ex - 2.05, SURFACE_Y + 2.45, ez + 0.3, timber);
    put(0.36, 4.9, 0.44, ex + 2.05, SURFACE_Y + 2.45, ez + 0.3, timber);
    put(4.95, 0.44, 0.52, ex, SURFACE_Y + 4.7, ez + 0.3, timber);
    put(4.4, 0.3, 0.44, ex, SURFACE_Y + 5.2, ez + 0.24, timberDark);
    // m?os-francesas
    put(0.2, 1.6, 0.3, ex - 1.72, SURFACE_Y + 3.95, ez + 0.38, timberDark, 0.55);
    put(0.2, 1.6, 0.3, ex + 1.72, SURFACE_Y + 3.95, ez + 0.38, timberDark, -0.55);

    // quadros de sustenta??o (gombeiras) dentro do t?nel
    for (const tz of [20.6, 18.9]) {
      put(0.38, 4.9, 0.38, ex - 1.85, SURFACE_Y + 2.45, tz, timber);
      put(0.38, 4.9, 0.38, ex + 1.85, SURFACE_Y + 2.45, tz, timber);
      put(4.1, 0.4, 0.46, ex, SURFACE_Y + 4.7, tz, timber);
      put(0.16, 1.5, 0.28, ex - 1.55, SURFACE_Y + 4.0, tz, timberDark, 0.6);
      put(0.16, 1.5, 0.28, ex + 1.55, SURFACE_Y + 4.0, tz, timberDark, -0.6);
    }
    // vigas longitudinais do teto
    for (const dx of [-1.5, 0, 1.5]) {
      put(0.2, 0.2, 7.4, ex + dx, SURFACE_Y + 4.86, ez - 1.6, timberDark);
    }
    // lampi?es de parede dentro do t?nel
    for (const [lx, lz] of [[ex - 1.62, 20.0], [ex + 1.62, 18.4]]) {
      const rod = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.05), matIron);
      rod.position.set(lx, SURFACE_Y + 2.95, lz);
      entrance.add(rod);
      const glass2 = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.3, 0.2),
        new THREE.MeshBasicMaterial({ color: 0xffc98a }),
      );
      glass2.position.set(lx, SURFACE_Y + 2.45, lz);
      entrance.add(glass2);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.3), matIron);
      cap.position.set(lx, SURFACE_Y + 2.68, lz);
      entrance.add(cap);
      const halo2 = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0xffb75e, transparent: true, opacity: 0.35,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      halo2.scale.set(1.7, 1.7, 1);
      halo2.position.copy(glass2.position);
      entrance.add(halo2);
      const pl2 = new THREE.PointLight(0xffa347, 7, 7, 2);
      pl2.position.set(lx, SURFACE_Y + 2.45, lz);
      entrance.add(pl2);
    }

    // cavalete de extra??o + roda
    put(0.24, 7.4, 0.24, ex - 2.0, SURFACE_Y + 3.5, ez + 1.7, timber, 0.14);
    put(0.24, 7.4, 0.24, ex + 2.0, SURFACE_Y + 3.5, ez + 1.7, timber, -0.14);
    put(4.1, 0.22, 0.22, ex, SURFACE_Y + 6.9, ez + 1.7, timberDark);
    put(2.6, 0.18, 0.18, ex, SURFACE_Y + 5.2, ez + 1.7, timberDark);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.085, 6, 16), matIron);
    wheel.position.set(ex, SURFACE_Y + 7.25, ez + 1.68);
    entrance.add(wheel);
    put(0.05, 2.6, 0.05, ex, SURFACE_Y + 5.6, ez + 1.68, timberDark);

    // trilhos saindo do t?nel
    for (const dx of [-0.56, 0.56]) {
      put(0.1, 0.09, 9.5, ex + dx, SURFACE_Y + 0.06, ez + 4.9, matIron);
    }
    for (let i = 0; i < 8; i++) {
      put(1.5, 0.07, 0.28, ex, SURFACE_Y + 0.02, ez + 1.0 + i * 1.25, timberDark);
    }

    // carrinho de min?rio
    const cart = new THREE.Group();
    cart.position.set(ex + 3.4, SURFACE_Y + 0.12, ez + 4.2);
    cart.rotation.y = 0.22;
    entrance.add(cart);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.62, 1.35), timber);
    body.position.y = 0.42;
    cart.add(body);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.1, 1.15), timberDark);
    inner.position.y = 0.74;
    cart.add(inner);
    for (const [wx, wz] of [[-0.42, -0.45], [0.42, -0.45], [-0.42, 0.45], [0.42, 0.45]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 8), matIron);
      w.position.set(wx, 0.16, wz);
      w.rotation.z = Math.PI / 2;
      cart.add(w);
    }
    const load = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.42, 0),
      new THREE.MeshLambertMaterial({ color: 0x35353d }),
    );
    load.position.set(0, 0.86, 0);
    cart.add(load);

    // placa "MINA"
    const sc = document.createElement('canvas');
    sc.width = 256;
    sc.height = 96;
    const sg = sc.getContext('2d')!;
    sg.fillStyle = '#6b4a2c';
    sg.fillRect(0, 0, 256, 96);
    sg.strokeStyle = '#33241a';
    sg.lineWidth = 8;
    sg.strokeRect(4, 4, 248, 88);
    sg.fillStyle = '#f2c14e';
    sg.font = 'bold 48px ui-monospace, monospace';
    sg.textAlign = 'center';
    sg.textBaseline = 'middle';
    sg.fillText('MINA', 128, 52);
    const signTex = new THREE.CanvasTexture(sc);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 0.86),
      new THREE.MeshBasicMaterial({ map: signTex }),
    );
    sign.position.set(ex - 3.9, SURFACE_Y + 2.35, ez + 1.5);
    sign.rotation.y = 0.3;
    entrance.add(sign);
    put(0.1, 2.5, 0.1, ex - 4.85, SURFACE_Y + 1.25, ez + 1.5, timber);
    put(0.1, 2.5, 0.1, ex - 2.95, SURFACE_Y + 1.25, ez + 1.5, timber);

    // lanternas de ferro no quadro
    for (const dx of [-2.05, 2.05]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.3), matIron);
      box.position.set(ex + dx, SURFACE_Y + 3.15, ez + 0.62);
      entrance.add(box);
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.28, 0.2),
        new THREE.MeshBasicMaterial({ color: 0xffc46a }),
      );
      glass.position.copy(box.position);
      entrance.add(glass);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0xff9a3c, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      halo.scale.set(2.4, 2.4, 1);
      halo.position.copy(box.position);
      entrance.add(halo);
      const pl = new THREE.PointLight(0xffb75e, 7, 12, 2);
      pl.position.set(ex + dx, SURFACE_Y + 3.2, ez + 0.9);
      entrance.add(pl);
      torchLights.push(pl);
    }

    // caixotes e barril
    put(0.7, 0.7, 0.7, ex + 4.9, SURFACE_Y + 0.35, ez + 2.2, timber, 0, 0.3);
    put(0.6, 0.6, 0.6, ex + 4.9, SURFACE_Y + 0.95, ez + 2.2, timber, 0, -0.2);
  })();

  /* -------- caminho e postes -------- */

  /* -------- postes de ilumina??o -------- */

  const matPostWood = new THREE.MeshLambertMaterial({
    map: plankTexture('#6b4a2c', '#3d2a18', '#8a6540', 77),
  });
  const matLampIron = new THREE.MeshLambertMaterial({ color: 0x3a3f45 });
  const matGlass = new THREE.MeshBasicMaterial({ color: 0xffd07a });
  const matChain = new THREE.MeshLambertMaterial({ color: 0x4a5058 });

  // pontos de poste: caminha cada segmento, alternando o lado da margem
  const lampSpots: { x: number; z: number; nx: number; nz: number; side?: number }[] = [];
  for (const seg of PATH_SEGMENTS) {
    for (let i = 0; i < seg.length - 1; i++) {
      const [ax, az] = seg[i];
      const [bx, bz] = seg[i + 1];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      const n = Math.max(1, Math.round(len / 5));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        lampSpots.push({
          x: ax + (bx - ax) * t,
          z: az + (bz - az) * t,
          nx, nz,
        });
      }
    }
  }

  // o poste do meio da curva vai para a outra margem do caminho
  if (lampSpots.length > 1) {
    lampSpots[1] = { x: 27.6, z: 30.4, nx: 0.744, nz: 0.665, side: 1 };
  }

  // poste extra: ilumina a frente da casa
  lampSpots.push({ x: 25.2, z: 29.6, nx: -0.65, nz: 0.76, side: 1 });

  // postes removidos a pedido (coordenadas onde estavam)
  const LAMP_REMOVE: [number, number][] = [[26.5, 28.0], [21.85, 30.46]];

  function makeLamp(px: number, pz: number, side: number, nx: number, nz: number) {
    for (const [rx, rz] of LAMP_REMOVE) {
      if (Math.hypot(px - rx, pz - rz) < 2.3) return;
    }

    // nada de poste dentro do pr?dio nem no v?o da porta
    if (px > 7.6 && px < 17 && pz > 16.6 && pz < 32.6) return;
    // nada de poste em cima da porta, do spawn ou da entrada da mina
    if (Math.hypot(px - 15.7, pz - 24.6) < 2.2) return;
    if (Math.hypot(px - 30.3, pz - 27.1) < 2.9) return;
    if (Math.hypot(px - 39, pz - 22.3) < 5.4) return;

    const base = world.surfaceYAt(Math.floor(px), Math.floor(pz)) + 1;
    const g = new THREE.Group();
    g.position.set(px, base, pz);
    const toRoadX = -nx * side;
    const toRoadZ = -nz * side;
    g.rotation.y = Math.atan2(-toRoadZ, toRoadX);
    village.add(g);

    const dir = 1;
    const add = (mesh: THREE.Mesh, x: number, y: number, z: number) => {
      mesh.position.set(x, y, z);
      g.add(mesh);
      return mesh;
    };

    add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.9, 0.2), matPostWood), 0, 1.95, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.42), matStone), 0, 0.14, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.17, 0.17), matPostWood), dir * 0.62, 3.72, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.24), matLampIron), dir * 0.1, 3.7, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.24), matLampIron), 0, 3.52, 0);

    const brace1 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.05, 5), matLampIron);
    brace1.rotation.z = dir * -0.95;
    add(brace1, dir * 0.42, 3.15, 0);
    const brace2 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.75, 5), matLampIron);
    brace2.rotation.z = dir * -0.25;
    add(brace2, dir * 1.0, 3.18, 0);

    for (let i = 0; i < 2; i++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 5, 8), matChain);
      link.rotation.y = i % 2 ? Math.PI / 2 : 0;
      add(link, dir * 1.24, 3.56 - i * 0.09, 0);
    }

    const lx = dir * 1.24;
    const ly = 3.0;

    const roof2 = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.26, 4), matLampIron);
    roof2.rotation.y = Math.PI / 4;
    add(roof2, lx, ly + 0.34, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 0.26), matGlass), lx, ly, 0);
    for (const [cxx, czz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.46, 0.035), matLampIron), lx + cxx, ly, czz);
    }
    add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.32), matLampIron), lx, ly - 0.25, 0);
    add(new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.14, 4), matLampIron), lx, ly - 0.35, 0);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffb75e, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    halo.scale.set(3.0, 3.0, 1);
    halo.position.set(lx, ly, 0);
    g.add(halo);

    // luz sempre acesa: a queda ? s? pela dist?ncia do pr?prio ponto de luz
    const pl = new THREE.PointLight(0xffb75e, 11, 14, 2);
    pl.position.set(lx, ly, 0);
    g.add(pl);
  }

  lampSpots.forEach((spot, idx) => {
    const side = spot.side ?? (idx % 2 === 0 ? 1 : -1);
    const off = 2.05 * side;
    makeLamp(spot.x + spot.nx * off, spot.z + spot.nz * off, side, spot.nx, spot.nz);
  });

  // poste novo na coordenada pedida (bra?o apontando para a trilha)
  makeLamp(19.5, 25.5, 1, -0.62, -0.78);

  /* -------- fogueira -------- */

  const fireFx = (() => {
    const bx = CAMPFIRE.x;
    const bz = CAMPFIRE.z;
    const by = world.surfaceYAt(Math.floor(bx), Math.floor(bz)) + 1;
    const g = new THREE.Group();
    g.position.set(bx, by, bz);
    village.add(g);

    // pedras em volta
    const stoneGeo = new THREE.DodecahedronGeometry(0.19, 0);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const st = new THREE.Mesh(stoneGeo, matStone);
      st.position.set(Math.cos(a) * 0.85, 0.1, Math.sin(a) * 0.85);
      st.scale.set(1, 0.7 + Math.random() * 0.3, 1);
      st.rotation.set(Math.random(), Math.random(), Math.random());
      g.add(st);
    }

    // buraco de cinzas
    const ash = new THREE.Mesh(
      new THREE.CircleGeometry(0.72, 16),
      new THREE.MeshBasicMaterial({ color: 0x2b241f }),
    );
    ash.rotation.x = -Math.PI / 2;
    ash.position.y = 0.02;
    g.add(ash);

    // lenha cruzada
    const logMat = new THREE.MeshLambertMaterial({ color: 0x4a3320 });
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.05, 6), logMat);
      const a = (i / 4) * Math.PI + 0.3;
      log.position.set(Math.cos(a) * 0.16, 0.16, Math.sin(a) * 0.16);
      log.rotation.set(Math.PI / 2.6, a, 0);
      g.add(log);
    }

    // troncos para sentar em volta
    const seatMat = new THREE.MeshLambertMaterial({ color: 0x5a3d24 });
    const seatMesh: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.55;
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.25, 2.05, 9), seatMat);
      seat.position.set(Math.cos(a) * 1.85, 0.24, Math.sin(a) * 1.85);
      seat.rotation.set(0, -a + Math.PI / 2, Math.PI / 2);
      seat.scale.set(1, 1, 1);
      g.add(seat);
      seatMesh.push(seat);
      // apoio: dois toquinhos embaixo
      for (const t of [-0.75, 0.75]) {
        const wedge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.26), seatMat);
        wedge.position.set(Math.cos(a) * 1.85 - Math.sin(a) * t, 0.05, Math.sin(a) * 1.85 + Math.cos(a) * t);
        wedge.rotation.y = -a;
        g.add(wedge);
      }
    }

    // marshmallows em espetos
    const mallowMat = new THREE.MeshLambertMaterial({ color: 0xf6ebd7 });
    const toastedMat = new THREE.MeshLambertMaterial({ color: 0xd8b083 });
    const stickMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2c });
    const up = new THREE.Vector3(0, 1, 0);
    const stickBetween = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      const a3 = new THREE.Vector3(ax, ay, az);
      const b3 = new THREE.Vector3(bx, by, bz);
      const mid = a3.clone().add(b3).multiplyScalar(0.5);
      const len = a3.distanceTo(b3);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, len, 5), stickMat);
      st.position.copy(mid);
      st.quaternion.setFromUnitVectors(up, b3.clone().sub(a3).normalize());
      g.add(st);
      return b3;
    };
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.2;
      const base = new THREE.Vector3(Math.cos(a) * 1.25, 0.12, Math.sin(a) * 1.25);
      const tip = new THREE.Vector3(Math.cos(a) * 0.62, 0.78, Math.sin(a) * 0.62);
      stickBetween(base.x, base.y, base.z, tip.x, tip.y, tip.z);
      const mm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072, 0.072, 0.13, 10),
        i === 1 ? toastedMat : mallowMat,
      );
      mm.position.copy(tip);
      mm.rotation.z = Math.PI / 2;
      mm.rotation.y = -a;
      g.add(mm);
    }
    // chamas (cones aditivos, animados)
    const flames: THREE.Mesh[] = [];
    const flameCols = [0xffd166, 0xff9a3c, 0xff6a2a];
    for (let i = 0; i < 3; i++) {
      const fl = new THREE.Mesh(
        new THREE.ConeGeometry(0.22 - i * 0.05, 0.72 - i * 0.14, 6),
        new THREE.MeshBasicMaterial({
          color: flameCols[i], transparent: true, opacity: 0.85,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }),
      );
      fl.position.set((i - 1) * 0.07, 0.42 - i * 0.04, (i - 1) * 0.05);
      g.add(fl);
      flames.push(fl);
    }

    // brasas subindo
    const EN = 26;
    const epos = new Float32Array(EN * 3);
    const ebase: { a: number; r: number; sp: number; ph: number }[] = [];
    for (let i = 0; i < EN; i++) {
      ebase.push({ a: Math.random() * 6.28, r: Math.random() * 0.3, sp: 0.5 + Math.random() * 0.8, ph: Math.random() * 6.28 });
    }
    const egeo = new THREE.BufferGeometry();
    egeo.setAttribute('position', new THREE.BufferAttribute(epos, 3));
    const embers = new THREE.Points(egeo, new THREE.PointsMaterial({
      map: glowTex, color: 0xffb45e, size: 0.09, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    embers.frustumCulled = false;
    g.add(embers);

    // fuma?a
    const smoke: THREE.Sprite[] = [];
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0x6b6560, transparent: true, opacity: 0,
        depthWrite: false,
      }));
      sp.scale.setScalar(0.6);
      g.add(sp);
      smoke.push(sp);
    }

    const light = new THREE.PointLight(0xff9a3c, 9, 9, 2);
    light.position.set(0, 0.7, 0);
    g.add(light);

    return { flames, embers, ebase, smoke, light, by };
  })();

  /* -------- mato: ?rvores, pedras, tufos -------- */

  /* -------- vaga-lumes -------- */

  const FF_COUNT = 300;
  const ffPos = new Float32Array(FF_COUNT * 3);
  const ffBase = new Float32Array(FF_COUNT * 3);
  const ffPhase = new Float32Array(FF_COUNT);
  const ffRnd = mulberry32(555);
  for (let i = 0; i < FF_COUNT; i++) {
    let fx = 2 + ffRnd() * 44;
    let fz = 2 + ffRnd() * 44;
    // nada de vaga-lume dentro da casa
    if (fx > 12 && fx < 26 && fz > 19 && fz < 37) {
      fx = fx < 19 ? 9 : 29;
    }
    ffBase[i * 3] = fx;
    ffBase[i * 3 + 1] = SURFACE_Y + 0.5 + ffRnd() * 3.4;
    ffBase[i * 3 + 2] = fz;
    ffPhase[i] = ffRnd() * 6.28;
    ffPos[i * 3] = ffBase[i * 3];
    ffPos[i * 3 + 1] = ffBase[i * 3 + 1];
    ffPos[i * 3 + 2] = ffBase[i * 3 + 2];
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const ffMat = new THREE.PointsMaterial({
    color: 0xd9ff8a,
    size: 0.17,
    map: glowTex,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  const props = new THREE.Group();
  scene.add(props);

  (() => {
    const rnd = mulberry32(4242);
    const dummy = new THREE.Object3D();
    const gy = (x: number, z: number) => world.surfaceYAt(Math.floor(x), Math.floor(z)) + 1;
    const villageRect = (x: number, z: number) => x > 5 && x < 37 && z > 16 && z < 34;
    const houseClear = (x: number, z: number) => x > 5.5 && x < 17 && z > 16.5 && z < 32.5;
    const nearFire = (x: number, z: number) => Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 2.8;
    const nearMine = (x: number, z: number) =>
      Math.hypot(x - 39, z - 14) < 10 || (x > 35 && x < 44 && z > 19 && z < 33);
    const nearPath = (x: number, z: number) => {
      let best = 1e9;
      for (const seg of PATH_SEGMENTS) {
        for (let i = 0; i < seg.length - 1; i++) {
          const [ax, az] = seg[i];
          const [bx, bz] = seg[i + 1];
          const dx = bx - ax, dz = bz - az;
          const l2 = dx * dx + dz * dz || 1;
          let t = ((x - ax) * dx + (z - az) * dz) / l2;
          t = Math.max(0, Math.min(1, t));
          best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
        }
      }
      return best;
    };

    const pines: { x: number; z: number; s: number }[] = [];
    const rounds: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < 700; i++) {
      const x = 3 + rnd() * 42;
      const z = 3 + rnd() * 42;
      if (villageRect(x, z) || houseClear(x, z) || nearFire(x, z) || nearMine(x, z) || nearPath(x, z) < 1.6) continue;
      if (Math.hypot(x - 24, z - 33) < 6) continue;
      const s2 = 0.7 + rnd() * 1.0;
      (rnd() < 0.62 ? pines : rounds).push({ x, z, s: s2 });
    }

    const rocks: { x: number; z: number; s: number; rx: number; ry: number; rz: number }[] = [];
    for (let i = 0; i < 80; i++) {
      const x = 3 + rnd() * 42;
      const z = 3 + rnd() * 42;
      if (villageRect(x, z) || houseClear(x, z) || nearFire(x, z) || nearMine(x, z) || nearPath(x, z) < 1.2) continue;
      rocks.push({ x, z, s: 0.35 + rnd() * 0.8, rx: rnd() * 3, ry: rnd() * 3, rz: rnd() * 3 });
    }

    const bushes: { x: number; z: number; s: number; c: number }[] = [];
    for (let i = 0; i < 220; i++) {
      const x = 3 + rnd() * 42;
      const z = 3 + rnd() * 42;
      if (villageRect(x, z) || houseClear(x, z) || nearFire(x, z) || nearMine(x, z) || nearPath(x, z) < 1.2) continue;
      bushes.push({ x, z, s: 0.35 + rnd() * 0.45, c: rnd() });
    }

    const blades: { x: number; z: number; h: number; ry: number; t: number }[] = [];
    for (let i = 0; i < 2000; i++) {
      const x = 2 + rnd() * 44;
      const z = 2 + rnd() * 44;
      if (villageRect(x, z) || houseClear(x, z) || nearFire(x, z) || nearMine(x, z) || nearPath(x, z) < 1.5) continue;
      blades.push({ x, z, h: 0.35 + rnd() * 0.55, ry: rnd() * 3, t: rnd() });
    }

    const flowers: { x: number; z: number; h: number; c: number; ry: number }[] = [];
    for (let i = 0; i < 320; i++) {
      const x = 2 + rnd() * 44;
      const z = 2 + rnd() * 44;
      if (villageRect(x, z) || houseClear(x, z) || nearFire(x, z) || nearMine(x, z) || nearPath(x, z) < 1.4) continue;
      const cores = [0xffd166, 0xff8fa3, 0xf2f2f2, 0xc084fc, 0xffb347];
      flowers.push({ x, z, h: 0.22 + rnd() * 0.2, c: cores[Math.floor(rnd() * cores.length)], ry: rnd() * 3 });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.09, 0.16, 1.6, 5);
    const cone1Geo = new THREE.ConeGeometry(1.0, 1.9, 7);
    const cone2Geo = new THREE.ConeGeometry(0.68, 1.4, 7);
    const roundGeo = new THREE.IcosahedronGeometry(1.0, 1);
    const roundGeo2 = new THREE.IcosahedronGeometry(0.66, 1);
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const bushGeo = new THREE.IcosahedronGeometry(1, 1);
    const bladeGeo = new THREE.BoxGeometry(0.055, 1, 0.055);
    const stemGeo = new THREE.BoxGeometry(0.035, 1, 0.035);
    const headGeo = new THREE.DodecahedronGeometry(0.085, 0);

    const matTrunk = new THREE.MeshLambertMaterial({ color: 0x5a4028 });
    const matPineA = new THREE.MeshLambertMaterial({ color: 0x2b3d1c });
    const matPineB = new THREE.MeshLambertMaterial({ color: 0x35491f });
    const matRound = new THREE.MeshLambertMaterial({ color: 0x3a5223 });
    const matRound2 = new THREE.MeshLambertMaterial({ color: 0x44601f });
    const matRock = new THREE.MeshLambertMaterial({ color: 0x646d78 });
    const matBush = new THREE.MeshLambertMaterial({ color: 0x35471f });
    const matBlade = new THREE.MeshLambertMaterial({ color: 0x6d7d3c });
    const matStem = new THREE.MeshLambertMaterial({ color: 0x4f6b2f });
    const matHead = new THREE.MeshLambertMaterial({ color: 0xffffff });

    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number) => {
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
      mesh.frustumCulled = true;
      props.add(mesh);
      return mesh;
    };

    const trunkMesh = inst(trunkGeo, matTrunk, pines.length + rounds.length);
    const c1 = inst(cone1Geo, matPineA, pines.length);
    const c2 = inst(cone2Geo, matPineB, pines.length);
    const r1 = inst(roundGeo, matRound, rounds.length);
    const r2 = inst(roundGeo2, matRound2, rounds.length);
    const rockMesh = inst(rockGeo, matRock, rocks.length);
    const bushMesh = inst(bushGeo, matBush, bushes.length);
    const bladeMesh = inst(bladeGeo, matBlade, blades.length);
    const stemMesh = inst(stemGeo, matStem, flowers.length);
    const headMesh = inst(headGeo, matHead, flowers.length);

    let ti = 0;
    const putTrunk = (x: number, z: number, s2: number, h: number) => {
      const base = gy(x, z);
      dummy.position.set(x, base + (h * s2) / 2, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s2, s2 * (h / 1.6), s2);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(ti++, dummy.matrix);
      return base;
    };

    pines.forEach((t, i) => {
      const base = putTrunk(t.x, t.z, t.s, 1.6);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(t.s);
      dummy.position.set(t.x, base + 2.1 * t.s, t.z);
      dummy.updateMatrix();
      c1.setMatrixAt(i, dummy.matrix);
      dummy.position.set(t.x, base + 3.0 * t.s, t.z);
      dummy.updateMatrix();
      c2.setMatrixAt(i, dummy.matrix);
      propColliders.push({ x: t.x, z: t.z, r: 0.35 * t.s });
    });

    rounds.forEach((t, i) => {
      const base = putTrunk(t.x, t.z, t.s, 1.9);
      dummy.rotation.set(0.2, i, 0.1);
      dummy.scale.setScalar(1.15 * t.s);
      dummy.position.set(t.x, base + 2.4 * t.s, t.z);
      dummy.updateMatrix();
      r1.setMatrixAt(i, dummy.matrix);
      dummy.rotation.set(0, i * 1.7, 0);
      dummy.scale.setScalar(0.95 * t.s);
      dummy.position.set(t.x + 0.5 * t.s, base + 2.9 * t.s, t.z - 0.3 * t.s);
      dummy.updateMatrix();
      r2.setMatrixAt(i, dummy.matrix);
      propColliders.push({ x: t.x, z: t.z, r: 0.4 * t.s });
    });

    rocks.forEach((r, i) => {
      const base = gy(r.x, r.z);
      dummy.position.set(r.x, base + r.s * 0.45, r.z);
      dummy.rotation.set(r.rx, r.ry, r.rz);
      dummy.scale.setScalar(r.s);
      dummy.updateMatrix();
      rockMesh.setMatrixAt(i, dummy.matrix);
      propColliders.push({ x: r.x, z: r.z, r: r.s * 0.75 });
    });

    bushes.forEach((bs, i) => {
      const base = gy(bs.x, bs.z);
      dummy.position.set(bs.x, base + bs.s * 0.55, bs.z);
      dummy.rotation.set(bs.c * 3, bs.c * 5, 0);
      dummy.scale.set(bs.s, bs.s * 0.75, bs.s);
      dummy.updateMatrix();
      bushMesh.setMatrixAt(i, dummy.matrix);
    });

    blades.forEach((bl, i) => {
      const base = gy(bl.x, bl.z);
      dummy.position.set(bl.x, base + bl.h / 2, bl.z);
      dummy.rotation.set(0, bl.ry, (bl.t - 0.5) * 0.25);
      dummy.scale.set(1, bl.h, 1);
      dummy.updateMatrix();
      bladeMesh.setMatrixAt(i, dummy.matrix);
    });

    const tmpC = new THREE.Color();
    flowers.forEach((f, i) => {
      const base = gy(f.x, f.z);
      dummy.position.set(f.x, base + f.h / 2, f.z);
      dummy.rotation.set(0, f.ry, (f.h - 0.3) * 0.4);
      dummy.scale.set(1, f.h, 1);
      dummy.updateMatrix();
      stemMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(f.x, base + f.h + 0.03, f.z);
      dummy.rotation.set(0, f.ry, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      headMesh.setMatrixAt(i, dummy.matrix);
      headMesh.setColorAt(i, tmpC.setHex(f.c));
    });

    for (const mesh of [trunkMesh, c1, c2, r1, r2, rockMesh, bushMesh, bladeMesh, stemMesh, headMesh]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  })();

  // a fogueira tamb?m bloqueia passagem
  propColliders.push({ x: CAMPFIRE.x, z: CAMPFIRE.z, r: 0.62 });

  /* -------- modo -------- */

  let modeKind: WorldKind = 'surface';
  let lampOn = true;

  function applyLamp() {
    const surface = modeKind === 'surface';
    lamp.intensity = lampOn ? (surface ? 3.6 : 11.5) : 0.02;
  }

  function setBrightness(v: number) {
    renderer.domElement.style.filter = v === 1 ? '' : 'brightness(' + v.toFixed(2) + ')';
  }

  function setPixelRatio(ratio: number) {
    renderer.setPixelRatio(ratio);
  }

  function setLamp(on: boolean) {
    lampOn = on;
    applyLamp();
  }

  function setMode(kind: WorldKind) {
    modeKind = kind;
    const surface = kind === 'surface';
    scene.background = new THREE.Color(surface ? 0x070b14 : 0x010203);
    scene.fog = new THREE.Fog(surface ? 0x070b14 : 0x010203, surface ? 10 : 1.5, surface ? 40 : 16);
    sun.visible = false;
    moon.visible = surface;
    hemi.intensity = surface ? 0.22 : 0.045;
    ambient.intensity = surface ? 0.09 : 0.03;
    applyLamp();
    village.visible = surface;
    props.visible = surface;
    skyMesh.visible = surface;
    horizonFloor.visible = surface;
    if (starMesh) starMesh.visible = surface;
    moonSprite.visible = surface;
    entrance.visible = surface;
    fireflies.visible = surface;
  }

  /* -------- loop -------- */

  let swing = 0;
  let bob = 0;

  function render(dt: number, mining: boolean, moving: boolean) {
    // golpe: sobe, desce r?pido, volta
    if (mining) swing += dt * 10.5;
    else swing += (0 - swing) * Math.min(1, dt * 7);

    bob += dt * (moving ? 9 : 2.2);
    const bobY = Math.sin(bob) * (moving ? 0.014 : 0.005);

    const arc = Math.sin(swing);
    const lift = Math.max(0, arc);
    const impact = Math.max(0, -arc);
    // leve inclina??o lateral no golpe + respira??o quando parado
    const sway = Math.sin(bob * 0.55) * 0.03;

    tool.rotation.x = -0.30 + arc * 0.85;
    tool.rotation.y = -0.18 + arc * 0.22;
    tool.rotation.z = -0.52 - arc * 0.5 + sway * 0.4;
    tool.position.x = 0.43 - lift * 0.03 + sway * 0.05;
    tool.position.y = -0.30 + bobY - impact * 0.10 + lift * 0.03;
    tool.position.z = -0.72 + impact * 0.07;

    // renderiza s? o que est? perto o suficiente para aparecer (fog corta antes)
    // rachadura: pulsa e treme enquanto a pedra est? sendo quebrada
    if (crackMesh.visible) {
      const tp = performance.now() * 0.001;
      const wob = 1 + Math.sin(tp * 21) * 0.018;
      crackMesh.scale.set((1.02 + crackProgress * 0.05) * wob, (1.02 + crackProgress * 0.05) * wob, (1.02 + crackProgress * 0.05) * wob);
      crackMat.opacity = 0.72 + Math.sin(tp * 17) * 0.22;
    }

    // destro?os: caem, quicam e desaparecem
    for (const d of debris) {
      if (d.life <= 0) continue;
      d.life -= dt;
      d.vel.y -= 24 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += dt * 7;
      d.mesh.rotation.y += dt * 5;
      d.mesh.rotation.z += dt * 6;
      if (d.mesh.position.y < 0.62) { d.mesh.position.y = 0.62; d.vel.y *= -0.34; d.vel.x *= 0.72; d.vel.z *= 0.72; }
      (d.mesh.material as THREE.MeshLambertMaterial).transparent = true;
      (d.mesh.material as THREE.MeshLambertMaterial).opacity = Math.min(1, d.life * 2.5);
      if (d.life <= 0) d.mesh.visible = false;
    }

    flushChunks();
    updateDust(dt);

    // fogueira
    if (village.visible) {
      const t = performance.now() * 0.001;
      for (let i = 0; i < fireFx.flames.length; i++) {
        const fl = fireFx.flames[i];
        const k = 0.82 + Math.sin(t * (9 + i * 2.3) + i) * 0.12 + Math.sin(t * 17 + i * 3) * 0.06;
        fl.scale.set(k, 0.8 + Math.sin(t * (7 + i) + i * 2) * 0.22, k);
        fl.rotation.y = t * (1.4 + i * 0.5);
      }
      fireFx.light.intensity = 8.2 + Math.sin(t * 11) * 0.9 + Math.sin(t * 23) * 0.5;

      const arr = fireFx.embers.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < fireFx.ebase.length; i++) {
        const e = fireFx.ebase[i];
        const ph = (t * e.sp + e.ph) % 2.2;
        arr[i * 3] = Math.cos(e.a + t * 0.3) * e.r * (1 + ph * 0.2);
        arr[i * 3 + 1] = 0.25 + ph;
        arr[i * 3 + 2] = Math.sin(e.a + t * 0.3) * e.r * (1 + ph * 0.2);
      }
      fireFx.embers.geometry.attributes.position.needsUpdate = true;

      for (let i = 0; i < fireFx.smoke.length; i++) {
        const sp = fireFx.smoke[i];
        const ph = ((t * 0.22 + i / fireFx.smoke.length) % 1);
        sp.position.set(Math.sin(t * 0.3 + i) * 0.18, 0.6 + ph * 2.2, Math.cos(t * 0.25 + i) * 0.18);
        sp.scale.setScalar(0.5 + ph * 1.5);
        (sp.material as THREE.SpriteMaterial).opacity = Math.max(0, (1 - ph) * 0.11);
      }
    }

    // tremula??o das tochas
    {
      const tt = performance.now() * 0.001;
      for (const t of torchPool) {
        if (!t.base) continue;
        t.light.intensity = t.base * (0.84 + Math.sin(tt * 11 + t.ph) * 0.1 + Math.sin(tt * 19 + t.ph * 2) * 0.07);
      }
    }

    for (const m of chunkMeshes) {
      if (!m) continue;
      const c = m.userData.center as THREE.Vector3;
      m.visible = c.distanceTo(camera.position) < 64;
    }

    // vaga-lumes: sobem e descem devagar
    if (fireflies.visible) {
      const t = performance.now() * 0.001;
      for (let i = 0; i < FF_COUNT; i++) {
        const ph = ffPhase[i];
        ffPos[i * 3] = ffBase[i * 3] + Math.sin(t * 0.5 + ph) * 0.55;
        ffPos[i * 3 + 1] = ffBase[i * 3 + 1] + Math.sin(t * 0.9 + ph * 1.7) * 0.42;
        ffPos[i * 3 + 2] = ffBase[i * 3 + 2] + Math.cos(t * 0.43 + ph) * 0.55;
      }
      ffGeo.attributes.position.needsUpdate = true;
    }

    for (let i = 0; i < torchLights.length; i++) {
      torchLights[i].intensity = 6 + Math.sin(performance.now() * 0.008 + i * 2.1) * 1.8;
    }

    for (const g of portalGroup.children) {
      const u = g.userData as {
        style: 'ring' | 'wall' | 'vortex' | 'orb'; phase: number; tex?: THREE.Texture;
        core?: THREE.Object3D; beam?: THREE.Mesh;
        inner?: THREE.Object3D; outer?: THREE.Object3D; glow: THREE.Sprite; sparks?: THREE.Object3D[];
        parts?: THREE.Points; pmeta?: { r: number; a: number; z?: number; y?: number; sp: number; k: number }[];
      };
      u.phase += dt;
      if (u.style === 'ring') g.rotation.y = Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z);
      const pulse = 0.9 + Math.sin(u.phase * 2.2) * 0.1;
      if (u.style === 'ring') {
        u.inner!.rotation.z += dt * 1.4;
        u.outer!.rotation.z -= dt * 0.5;
        u.glow.scale.set(3.8 * pulse, 3.8 * pulse, 1);
        const sparks = u.sparks!;
        sparks.forEach((sp, i) => {
          const a2 = u.phase * 0.9 + (i / sparks.length) * Math.PI * 2;
          const r = 1.05 + Math.sin(u.phase * 1.7 + i) * 0.12;
          sp.position.set(Math.cos(a2) * r, Math.sin(a2) * r * 1.05, 0.1 + Math.sin(u.phase + i) * 0.06);
          sp.scale.setScalar(0.6 + Math.abs(Math.sin(u.phase * 2 + i)) * 0.9);
        });
      } else if (u.style === 'orb') {
        // orbe 360: n?cleo girando em dois eixos + part?culas orbitando
        if (u.core) {
          u.core.rotation.y += dt * 0.5;
          u.core.rotation.x += dt * 0.18;
        }
        if (u.tex) u.tex.rotation += dt * 0.55;
        u.glow.scale.set(3.6 * pulse, 3.6 * pulse, 1);

        if (u.parts && u.pmeta) {
          const arr = u.parts.geometry.attributes.position.array as Float32Array;
          for (let i = 0; i < u.pmeta.length; i++) {
            const m = u.pmeta[i];
            m.a += m.sp * dt * 0.9;
            const rr = m.r * (1 + Math.sin(u.phase * 1.3 + m.k) * 0.06);
            arr[i * 3] = Math.cos(m.a) * rr;
            arr[i * 3 + 1] = (m.y ?? 0) + Math.sin(u.phase * 1.7 + m.k) * 0.18;
            arr[i * 3 + 2] = Math.sin(m.a) * rr;
          }
          u.parts.geometry.attributes.position.needsUpdate = true;
          (u.parts.material as THREE.PointsMaterial).opacity = 0.78 + Math.sin(u.phase * 2.6) * 0.16;
        }
      } else {
        if (u.tex) u.tex.rotation += dt * (u.style === 'wall' ? 0.42 : 0.6);
        if (u.beam) {
          const m = u.beam.material as THREE.MeshBasicMaterial;
          m.opacity = 0.11 + Math.sin(u.phase * 2.1) * 0.035;
          u.beam.rotation.y += dt * 0.35;
          u.beam.scale.x = 1 + Math.sin(u.phase * 1.4) * 0.06;
          u.beam.scale.z = u.beam.scale.x;
        }

        // part?culas: espiralam para dentro do portal e renascem na borda
        if (u.parts && u.pmeta) {
          const arr = u.parts.geometry.attributes.position.array as Float32Array;
          for (let i = 0; i < u.pmeta.length; i++) {
            const m = u.pmeta[i];
            m.a += m.sp * dt * 1.6;
            m.r -= dt * (0.16 + m.sp * 0.05);
            if (m.r < 0.16) m.r = 2.8 + Math.random() * 0.55;
            const wob = 1 + Math.sin(u.phase * 1.6 + m.k) * 0.05;
            arr[i * 3] = Math.cos(m.a) * m.r * 1.12 * wob;
            arr[i * 3 + 1] = Math.sin(m.a) * m.r * 0.92 * wob;
            arr[i * 3 + 2] = (m.z ?? 0) + Math.sin(u.phase * 2.1 + m.k) * 0.16;
          }
          u.parts.geometry.attributes.position.needsUpdate = true;
          (u.parts.material as THREE.PointsMaterial).opacity = 0.8 + Math.sin(u.phase * 2.4) * 0.15;
        }
        const base = u.style === 'wall' ? 5.4 : 4.6;
        u.glow.scale.set(base * pulse, base * pulse * (u.style === 'wall' ? 1.15 : 1), 1);
      }
    }

    if (shakeAmp > 0.0015) {
      camera.position.x += (Math.random() - 0.5) * shakeAmp;
      camera.position.y += (Math.random() - 0.5) * shakeAmp * 0.7;
      camera.position.z += (Math.random() - 0.5) * shakeAmp;
      shakeAmp *= Math.max(0, 1 - dt * 5.5);
    }

    renderer.render(scene, camera);
  }

  function resize(w: number, h: number) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  /* -------- constru??es do jogador -------- */

  const builtGroup = new THREE.Group();
  scene.add(builtGroup);
  const matLadderWood = new THREE.MeshLambertMaterial({
    map: plankTexture('#8a6134', '#4a3016', '#b98a4e', 91),
  });
  const matSupportWood = new THREE.MeshLambertMaterial({
    map: plankTexture('#6b4a2c', '#3d2a18', '#a5793f', 63),
  });
  let shakeAmp = 0;

  // pool fixo de luzes de tocha: o n?mero de luzes nunca muda (evita recompilar shader)
  const torchPool: { light: THREE.PointLight; base: number; ph: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const l = new THREE.PointLight(0xffa14a, 0, 9, 2);
    l.position.set(0, -60, 0);
    scene.add(l);
    torchPool.push({ light: l, base: 0, ph: Math.random() * 6.28 });
  }
  let torchNext = 0;

  function placeTorch(x: number, y: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x + 0.5, y, z + 0.5);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.048, 0.44, 6), matSupportWood);
    stick.position.y = 0.22;
    g.add(stick);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 6), matLadderWood);
    band.position.y = 0.4;
    g.add(band);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.085, 0.24, 6),
      new THREE.MeshBasicMaterial({ color: 0xffc368 }),
    );
    flame.position.y = 0.55;
    g.add(flame);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xff9a3c, transparent: true, opacity: 0.45,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    halo.scale.set(1.7, 1.7, 1);
    halo.position.y = 0.55;
    g.add(halo);
    builtGroup.add(g);

    const slot = torchPool[torchNext % torchPool.length];
    torchNext++;
    slot.light.position.set(x + 0.5, y + 0.62, z + 0.5);
    slot.base = 9;
    slot.light.intensity = 9;
  }

  function placeLadder(x: number, y: number, z: number, axis: 'x' | 'z') {
    const g = new THREE.Group();
    g.position.set(x + 0.5, y, z + 0.5);
    if (axis === 'x') g.rotation.y = Math.PI / 2;
    for (const sx of [-0.3, 0.3]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.02, 0.1), matLadderWood);
      rail.position.set(sx, 0.51, 0);
      g.add(rail);
    }
    for (let i = 0; i < 4; i++) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.08), matLadderWood);
      rung.position.set(0, 0.13 + i * 0.25, 0);
      g.add(rung);
    }
    builtGroup.add(g);
  }

  function placeSupport(x: number, y0: number, z: number, y1: number) {
    const h = Math.max(0.6, y1 - y0);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.62), matSupportWood);
    base.position.set(x + 0.5, y0 + 0.09, z + 0.5);
    builtGroup.add(base);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, h, 0.34), matSupportWood);
    post.position.set(x + 0.5, y0 + h / 2, z + 0.5);
    builtGroup.add(post);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.2, 0.7), matSupportWood);
    cap.position.set(x + 0.5, y0 + h - 0.1, z + 0.5);
    builtGroup.add(cap);
    for (const sz of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.1), matSupportWood);
      brace.position.set(x + 0.5, y0 + h * 0.78, z + 0.5 + sz * 0.22);
      brace.rotation.x = sz * 0.55;
      builtGroup.add(brace);
    }
  }

  function clearBuilds() {
    for (const t of torchPool) { t.base = 0; t.light.intensity = 0; t.light.position.set(0, -60, 0); }
    torchNext = 0;
    while (builtGroup.children.length) {
      const ch = builtGroup.children.pop()!;
      ch.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
    }
  }

  function shake(amp: number) {
    shakeAmp = Math.max(shakeAmp, amp);
  }

  build(world);
  setMode(world.kind);
  setPortals(world.portals);

  return {
    scene, camera, renderer, resize, build, setMode, setLamp, removeBlock,
    setCrack, clearCrack, addBlock, removeBlocksBatch, setBlocksBatch, spawnDebris, setPortals, render, setPixelRatio, setBrightness,
    placeLadder, placeSupport, placeTorch, clearBuilds, shake, collapseFx, spawnDust,
  };
}
