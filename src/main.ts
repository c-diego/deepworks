import * as THREE from 'three';
import { VoxelWorld, VX, VY, VZ, SURFACE_Y, AIR, isOre, oreId, ROCK_BEDROCK, ROCK_STONE, type Portal } from './voxel';
import { createRenderer3D, propColliders, CAMPFIRE, type Renderer3D } from './render3d';
import {
  ORES, ROCKS, PICKAXES, PACKS, MARKET_DEPTH, levelName,
} from './config';
import { Sfx } from './audio';

/* ---------------------------------------------------------------- setup */

const el = (id: string) => document.getElementById(id) as HTMLElement;
const hud = el('hud');
const startEl = el('start');
const toastEl = el('toast');
const promptEl = el('prompt');
const elDepot = el('depot');
const elDepth = el('depth');
const elLayer = el('layer');
const elPackText = el('packtext');
const elPackFill = el('packfill');
const elChips = el('chips');
const elMoney = el('money');
const elFps = el('fps');
const elPanel = el('panel');
const elPanelTitle = el('panel-title');
const elPanelBody = el('panel-body');
const mmCanvas = document.getElementById('minimap') as HTMLCanvasElement | null;
const cX = document.getElementById('c-x');
const cY = document.getElementById('c-y');
const cZ = document.getElementById('c-z');
const cT = document.getElementById('c-t');
const cYaw = document.getElementById('c-yaw');
const cDown = document.getElementById('c-down');
let coordTimer = 0;

/* ---------------------------------------------------------------- objetivos */

type Goal = { id: string; name: string; need: number; have: number; done: boolean };
const goals: Goal[] = [
  { id: 'mine',    name: 'Entrar na mina',              need: 1,   have: 0, done: false },
  { id: 'copper',  name: 'Minerar 5 cobres',            need: 5,   have: 0, done: false },
  { id: 'sell',    name: 'Vender $500 em minérios', need: 500, have: 0, done: false },
  { id: 'depth2',  name: 'Chegar ao Poço',          need: 2,   have: 0, done: false },
  { id: 'support', name: 'Firmar um pilar',             need: 1,   have: 0, done: false },
];

function goalProgress(id: string, value: number, add = false) {
  const g = goals.find((q) => q.id === id);
  if (!g) return;
  g.have = add ? g.have + value : Math.max(g.have, value);
  if (!g.done && g.have >= g.need) {
    g.done = true;
    g.have = g.need;
    sfx.pickup();
    toast('Objetivo cumprido: ' + g.name, 2.4);
  }
  renderGoals();
}

function renderGoals() {
  const ul = document.getElementById('goal-list');
  if (!ul) return;
  if (ul.children.length !== goals.length) {
    ul.innerHTML = goals
      .map((g) => '<li data-g="' + g.id + '"><span class="g-mark">○</span><span class="g-name"></span><span class="g-num"></span></li>')
      .join('');
  }
  for (const g of goals) {
    const li = ul.querySelector('li[data-g="' + g.id + '"]') as HTMLLIElement | null;
    if (!li) continue;
    li.classList.toggle('done', g.done);
    (li.querySelector('.g-mark') as HTMLElement).textContent = g.done ? '✔' : '○';
    (li.querySelector('.g-name') as HTMLElement).textContent = g.name;
    (li.querySelector('.g-num') as HTMLElement).textContent = g.done ? '' : Math.min(g.have, g.need) + '/' + g.need;
  }
}

const seedParam = Number(new URLSearchParams(location.search).get('seed'));
const SEED = Number.isFinite(seedParam) && seedParam > 0 ? seedParam : 1337;

const surfaceWorld = new VoxelWorld('surface', 0, SEED);
let world = surfaceWorld;
let curLevel = 0;

/** Cada descida gera uma caverna in?dita. */
function newMineWorld(level: number) {
  return new VoxelWorld('mine', level, (Math.random() * 1e9) | 0);
}
const r3d: Renderer3D = createRenderer3D(world);
const camera = r3d.camera;
const sfx = new Sfx();
document.body.appendChild(startEl);

/* ---------------------------------------------------------------- estado */

const player = {
  pos: new THREE.Vector3(30.3, SURFACE_Y, 27.1),
  vel: new THREE.Vector3(),
  yaw: 1.73,
  pitch: -0.05,
  onGround: false,
};

const RADIUS = 0.27;
const HEIGHT = 1.72;
const EYE = 1.6;
const GRAVITY = 24;
const JUMP = 7.4;
const SPEED = 5.6;

let started = false;
let paused = true;

/* ---------------------------------------------------------------- configura??es */

type BindAction = 'lamp' | 'torch' | 'ladder' | 'support';
const DEFAULT_BINDS: Record<BindAction, string> = { lamp: 'KeyF', torch: 'KeyT', ladder: 'KeyL', support: 'KeyG' };

let binds: Record<BindAction, string> = { ...DEFAULT_BINDS };
let brightness = 1;
let volume = 0.5;
let settingsOpen = false;
let captureBind: BindAction | null = null;

function keyLabel(code: string) {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map: Record<string, string> = {
    Space: 'ESPA?O', ShiftLeft: 'SHIFT', ControlLeft: 'CTRL', Escape: 'ESC',
    ArrowUp: '?', ArrowDown: '?', ArrowLeft: '?', ArrowRight: '?',
  };
  return map[code] ?? code;
}

function saveSettings() {
  try {
    localStorage.setItem('dw.settings', JSON.stringify({ brightness, volume, binds }));
  } catch { /* sem storage */ }
}

function applySettings() {
  r3d.setBrightness(brightness);
  sfx.setVolume(volume);
  const bEl = document.getElementById('set-bright') as HTMLInputElement | null;
  const vEl = document.getElementById('set-vol') as HTMLInputElement | null;
  const bv = document.getElementById('set-bright-val');
  const vv = document.getElementById('set-vol-val');
  if (bEl) bEl.value = String(Math.round(brightness * 100));
  if (vEl) vEl.value = String(Math.round(volume * 100));
  if (bv) bv.textContent = Math.round(brightness * 100) + '%';
  if (vv) vv.textContent = Math.round(volume * 100) + '%';
  document.querySelectorAll<HTMLButtonElement>('button.bind').forEach((btn) => {
    const act = btn.dataset.bind as BindAction;
    btn.textContent = keyLabel(binds[act]);
    btn.classList.remove('waiting');
  });
}

function loadSettings() {
  try {
    const raw = localStorage.getItem('dw.settings');
    if (!raw) return;
    const o = JSON.parse(raw) as { brightness?: number; volume?: number; binds?: Partial<Record<BindAction, string>> };
    if (typeof o.brightness === 'number') brightness = Math.max(0.6, Math.min(1.8, o.brightness));
    if (typeof o.volume === 'number') volume = Math.max(0, Math.min(1, o.volume));
    if (o.binds) binds = { ...DEFAULT_BINDS, ...o.binds };
  } catch { /* ignora */ }
}

function openSettings() {
  if (!started || dead) return;
  settingsOpen = true;
  paused = true;
  mining = false;
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  document.getElementById('settings')!.classList.add('show');
  applySettings();
}

function closeSettings() {
  if (!settingsOpen) return;
  settingsOpen = false;
  captureBind = null;
  paused = false;
  document.getElementById('settings')!.classList.remove('show');
  document.querySelectorAll('button.bind').forEach((b) => b.classList.remove('waiting'));
  if (started && !dead) lock();
}
let money = 0;
let pickTier = 0;
let packTier = 0;
const pack: number[] = new Array(ORES.length).fill(0);
const depot: number[] = new Array(ORES.length).fill(0);
const mktIndex = ORES.map(() => 1);
let mktTimer = 0;
let panelOpen: 'market' | 'shop' | null = null;
let sellHintShown = false;

const packCap = () => PACKS[packTier].cap;
const totalPack = () => pack.reduce((a, b) => a + b, 0);

let mining = false;
let helmetOn = true;
let stepDist = 0;
let mineHit: { x: number; y: number; z: number; type: number } | null = null;
let mineT = 0;
let mineCd = 0;
let chipT = 0;
let fireTimer = 0;

/** escadas colocadas pelo jogador (chave "x,y,z") */
const ladders = new Set<string>();
/** pilares de sustenta??o (centro em x/z) */
const supports: { x: number; z: number }[] = [];
/** colapsos agendados */
const collapses: { x: number; y: number; z: number; t: number }[] = [];
/** blocos cavados recentemente (para medir a escava??o de uma ?rea) */
const dug: { x: number; y: number; z: number; t: number }[] = [];
/** pedregulhos agendados para cair em cascata */
const pendingRocks: { x: number; y: number; z: number; c: number; t: number }[] = [];
const pendingDust: { x: number; y: number; z: number; s: number; t: number }[] = [];
let hitStop = 0;

let camY = SURFACE_Y;
let coyote = 0;
let jumpBuf = 0;
let portalArmed = false;
let portalGrace = 0;
let returnHold = 0;
let returnPortal: Portal | null = null;

const keys: Record<string, boolean> = {};

/* ---------------------------------------------------------------- input */

function lock() {
  const c = r3d.renderer.domElement as HTMLCanvasElement;
  if (document.pointerLockElement === c) return;
  try {
    const p = c.requestPointerLock?.() as unknown as Promise<void> | undefined;
    p?.catch?.(() => {});
  } catch { /* sem pointer lock */ }
}

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === r3d.renderer.domElement;
  if (locked) return;
  if (!started || dead || panelOpen || settingsOpen) return;
  // ESC do navegador sai do pointer lock sem entregar o evento: abre o menu aqui
  window.setTimeout(() => {
    if (!started || dead || panelOpen || settingsOpen) return;
    if (document.pointerLockElement) return;
    openSettings();
  }, 140);
});

r3d.renderer.domElement.addEventListener('click', () => {
  if (!started || panelOpen) return;
  lock();
});

document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== r3d.renderer.domElement) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch -= e.movementY * 0.0022;
  player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch));
});

window.addEventListener('keydown', (e) => {
  if (captureBind) {
    if (e.code === 'Escape') {
      captureBind = null;
      applySettings();
      return;
    }
    if (e.code !== 'Space') {
      binds[captureBind] = e.code;
      captureBind = null;
      saveSettings();
      applySettings();
    }
    e.preventDefault();
    return;
  }
  if (e.code === 'Escape') {
    if (settingsOpen) { closeSettings(); return; }
    if (panelOpen) { closePanel(); return; }
    if (started && !dead) { openSettings(); return; }
    return;
  }
  if (e.code === 'KeyP') {
    if (settingsOpen) closeSettings(); else openSettings();
    return;
  }
  if (settingsOpen) return;
  if (e.code === 'KeyM') { openPanel('market'); return; }
  if (e.code === 'KeyB') { openPanel('shop'); return; }
  if (e.code === 'KeyE') { interact(); return; }
  if (e.code === binds.ladder) { placeLadder(); return; }
  if (e.code === binds.torch) { placeTorch(); return; }
  if (e.code === binds.support) { placeSupport(); return; }
  if (e.code === binds.lamp) { helmetOn = !helmetOn; r3d.setLamp(helmetOn); toast(helmetOn ? 'Lanterna ligada' : 'Lanterna apagada', 1.2); return; }
  keys[e.code] = true;
  if (e.code === 'Space') e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

window.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || !started || panelOpen || settingsOpen) return;
  mining = true;
});
window.addEventListener('mouseup', () => { mining = false; });
window.addEventListener('resize', () => r3d.resize(window.innerWidth, window.innerHeight));

el('play')!.addEventListener('click', () => {
  if (started) return;
  started = true;
  paused = false;
  sfx.init();
  startEl.classList.add('gone');
  hud.classList.remove('hidden');
  lock();
  sfx.startMusic();
  toast('WASD anda, segure o clique para minerar, F lanterna. Na mina: L escada, G pilar, Q portal de volta.', 6);
});
el('panel-close')!.addEventListener('click', closePanel);
document.getElementById('respawn')!.addEventListener('click', () => respawn());

/* painel de configura??es */
document.getElementById('set-close')!.addEventListener('click', () => closeSettings());
document.getElementById('set-reset')!.addEventListener('click', () => {
  binds = { ...DEFAULT_BINDS };
  brightness = 1;
  volume = 0.5;
  saveSettings();
  applySettings();
});
{
  const bEl = document.getElementById('set-bright') as HTMLInputElement | null;
  const vEl = document.getElementById('set-vol') as HTMLInputElement | null;
  bEl?.addEventListener('input', () => {
    brightness = Number(bEl.value) / 100;
    r3d.setBrightness(brightness);
    const out = document.getElementById('set-bright-val');
    if (out) out.textContent = bEl.value + '%';
  });
  bEl?.addEventListener('change', saveSettings);
  vEl?.addEventListener('input', () => {
    volume = Number(vEl.value) / 100;
    sfx.setVolume(volume);
    const out = document.getElementById('set-vol-val');
    if (out) out.textContent = vEl.value + '%';
  });
  vEl?.addEventListener('change', saveSettings);
}
document.querySelectorAll<HTMLButtonElement>('button.bind').forEach((btn) => {
  btn.addEventListener('click', () => {
    captureBind = btn.dataset.bind as BindAction;
    document.querySelectorAll('button.bind').forEach((b) => b.classList.remove('waiting'));
    btn.classList.add('waiting');
    btn.textContent = '...';
  });
});
document.getElementById('btn-market')?.addEventListener('click', () => openPanel('market'));
document.getElementById('btn-shop')?.addEventListener('click', () => openPanel('shop'));

elChips.addEventListener('click', (ev) => {
  const chip = (ev.target as HTMLElement).closest('.chip') as HTMLElement | null;
  if (!chip) return;
  const ore = Number(chip.dataset.ore);
  if (Number.isFinite(ore)) dropOre(ore, ev.shiftKey ? pack[ore] : 1);
});

let toastTimer = 0;
function toast(msg: string, dur = 2) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), dur * 1000);
}

/* ---------------------------------------------------------------- mundos */

function allPortals(): Portal[] {
  return returnPortal ? [...world.portals, returnPortal] : world.portals;
}

function loadLevel(n: number) {
  curLevel = n;
  world = n === 0 ? surfaceWorld : newMineWorld(n);
  returnHold = 0;
  returnPortal = null;
  r3d.build(world);
  r3d.setMode(world.kind);
  sfx.setMusicMode(n === 0 ? 'surface' : 'mine');
  if (n > 0) goalProgress('mine', 1);
  if (n >= 2) goalProgress('depth2', n);
  r3d.setPortals(world.portals);
  r3d.clearBuilds();
  ladders.clear();
  supports.length = 0;
  collapses.length = 0;
  dug.length = 0;
  pendingRocks.length = 0;
  pendingDust.length = 0;

  let spot: { x: number; y: number; z: number };
  if (n === 0) {
    spot = { x: 39.5, y: SURFACE_Y, z: 24.5 };
  } else {
    const up = world.portals.find((q) => q.kind === 'up');
    spot = up ? freeSpot(up.x, up.z + 6, up.y) : { x: 30.3, y: SURFACE_Y, z: 27.1 };
  }

  player.pos.set(spot.x, spot.y, spot.z);
  player.vel.set(0, 0, 0);
  camY = spot.y;
  portalArmed = false;
  portalGrace = 1.4;
  mining = false;
  faceOpen();
  updateHud();
}

/** vira a c?mera para o lado mais aberto, para n?o nascer de cara na parede */
function faceOpen() {
  let bestYaw = 0;
  let bestScore = -999;
  for (let i = 0; i < 24; i++) {
    const yaw = (i / 24) * Math.PI * 2;
    const dx = -Math.sin(yaw);
    const dz = -Math.cos(yaw);
    const h = world.raycast(player.pos.x, player.pos.y + EYE, player.pos.z, dx, 0, dz, 10);
    const d = h ? Math.hypot(h.x + 0.5 - player.pos.x, h.z + 0.5 - player.pos.z) : 10;

    // penaliza olhar para um portal (n?o quero nascer de cara com o anel)
    let score = d;
    for (const p of world.portals) {
      const px = p.x + 0.5 - player.pos.x;
      const pz = p.z + 0.5 - player.pos.z;
      const dist = Math.hypot(px, pz);
      if (dist > 8) continue;
      const dot = (px * dx + pz * dz) / (dist || 1);
      if (dot > 0.55) score -= 6;
    }
    if (score > bestScore) { bestScore = score; bestYaw = yaw; }
  }
  player.yaw = bestYaw;
  player.pitch = -0.02;
}

/** acha um piso livre PERTO do portal (mesma altura), sem cair para o fundo do mundo */
function freeSpot(x0: number, z0: number, y0: number) {
  for (let r = 0; r < 16; r++) {
    for (const [dx, dz] of [[0, r], [0, -r], [r, 0], [-r, 0], [r, r], [-r, r], [r, -r], [-r, -r]]) {
      const x = Math.floor(x0 + dx);
      const z = Math.floor(z0 + dz);
      if (x < 1 || z < 1 || x > VX - 2 || z > VZ - 2) continue;
      for (let dy = 2; dy >= -2; dy--) {
        const y = y0 + dy;
        if (y < 2 || y > VY - 2) continue;
        if (!world.isSolid(x, y, z) && !world.isSolid(x, y + 1, z) && world.isSolid(x, y - 1, z)) {
          return { x: x + 0.5, y, z: z + 0.5 };
        }
      }
    }
  }
  return { x: x0 + 0.5, y: y0, z: z0 + 0.5 };
}

function usePortal(p: Portal) {
  sfx.enterPortal();
  loadLevel(p.to);
  toast(curLevel === 0 ? 'Superf?cie' : levelName(curLevel), 2);
}

function updatePortals(dt: number) {
  portalGrace = Math.max(0, portalGrace - dt);
  const ps = allPortals();
  let near = false;
  for (const p of ps) {
    const dx = player.pos.x - (p.x + 0.5);
    const dz = player.pos.z - (p.z + 0.5);
    const dy = player.pos.y - p.y;
    const d2 = dx * dx + dz * dz;
    if (d2 < 1.7 * 1.7 && Math.abs(dy) < 1.8) {
      near = true;
      if (portalArmed && portalGrace <= 0) { usePortal(p); return; }
    }
    if (d2 > 3.4 * 3.4) near = false;
  }
  if (!near) portalArmed = true;

  // segurar Q abre portal de volta
  if (curLevel > 0) {
    if (keys['KeyQ']) {
      returnHold += dt;
      if (returnHold >= 1 && !returnPortal) openReturnPortal();
    } else {
      returnHold = 0;
    }
  } else {
    returnHold = 0;
  }
}

function openReturnPortal() {
  const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  let x = Math.floor(player.pos.x + fwd.x * 2.6);
  let z = Math.floor(player.pos.z + fwd.z * 2.6);
  x = Math.max(1, Math.min(VX - 2, x));
  z = Math.max(1, Math.min(VZ - 2, z));
  let y = Math.floor(player.pos.y + 1.2);
  while (y > 1 && !world.isSolid(x, y - 1, z)) y--;

  // abre espaço se estiver dentro da rocha
  for (let dy = 0; dy < 2; dy++) {
    if (world.isSolid(x, y + dy, z)) r3d.removeBlock(world, x, y + dy, z);
  }

  returnPortal = { x, y, z, to: 0, kind: 'return' };
  r3d.setPortals(allPortals());
  sfx.deposit();
  toast('Portal aberto — ande até ele para voltar', 2.6);
}

/* ---------------------------------------------------------------- física */

/** pegada das constru??es (paredes s?lidas) */
const BUILDINGS_DEF = [
  // casa girada 90°: 7 de largura em x por 12 de profundidade em z, porta a leste
  { x: 12.2, z: 24.6, w: 7, d: 12, h: 3.3, doorOnX: true },
];

// paredes finas com v?o de porta: o jogador entra pela frente
const BUILDING_BOXES = BUILDINGS_DEF.flatMap((bd) => {
  const t = 0.34, dw = 1.7;
  const x0 = bd.x - bd.w / 2, x1 = bd.x + bd.w / 2;
  const z0 = bd.z - bd.d / 2, z1 = bd.z + bd.d / 2;
  const h = bd.h + 0.7;
  if (bd.doorOnX) {
    // porta na face leste (+x), v?o centrado em z
    return [
      { x0, z0, x1, z1: z0 + t, h },        // parede norte
      { x0, z0: z1 - t, x1, z1, h },        // parede sul
      { x0, z0, x1: x0 + t, z1, h },        // parede oeste (fundos)
      { x0: x1 - t, z0, x1, z1: bd.z - dw / 2, h },  // frente, lado norte
      { x0: x1 - t, z0: bd.z + dw / 2, x1, z1, h },  // frente, lado sul
    ];
  }
  return [
    { x0, z0, x1, z1: z0 + t, h },
    { x0, z0, x1: x0 + t, z1, h },
    { x0: x1 - t, z0, x1, z1, h },
    { x0, z0: z1 - t, x1: bd.x - dw / 2, z1, h },
    { x0: bd.x + dw / 2, z0: z1 - t, x1, z1, h },
  ];
});

function collides(x: number, y: number, z: number) {
  const x0 = Math.floor(x - RADIUS), x1 = Math.floor(x + RADIUS);
  const z0 = Math.floor(z - RADIUS), z1 = Math.floor(z + RADIUS);
  const y0 = Math.floor(y), y1 = Math.floor(y + HEIGHT);
  for (let yy = y0; yy <= y1; yy++) {
    for (let zz = z0; zz <= z1; zz++) {
      for (let xx = x0; xx <= x1; xx++) {
        if (world.isSolid(xx, yy, zz)) return true;
      }
    }
  }
  // paredes dos pr?dios
  if (curLevel === 0) {
    for (const b of BUILDING_BOXES) {
      if (y > SURFACE_Y + b.h) continue;
      if (x + RADIUS > b.x0 && x - RADIUS < b.x1 && z + RADIUS > b.z0 && z - RADIUS < b.z1) return true;
    }
  }

  // troncos e pedras da superf?cie (s? no mundo de cima)
  if (curLevel === 0 && y < SURFACE_Y + 4) {
    for (const c of propColliders) {
      const dx = x - c.x;
      const dz = z - c.z;
      const rr = c.r + RADIUS;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
  }

  return false;
}

function moveAxis(axis: 'x' | 'y' | 'z', delta: number) {
  const p = player.pos;
  const before = p[axis];
  p[axis] = before + delta;
  if (!collides(p.x, p.y, p.z)) return;

  if (axis === 'y') {
    if (delta < 0) player.onGround = true;
    p[axis] = before;
    player.vel[axis] = 0;
    return;
  }

  // degrau: sobe meio bloco ou um bloco inteiro se couber
  if (player.onGround || coyote > 0) {
    for (const dy of [0.52, 1.02]) {
      if (!collides(p.x, p.y + dy, p.z)) {
        p.y += dy;
        player.onGround = true;
        return;
      }
    }
  }

  p[axis] = before;
  player.vel[axis] = 0;
}

/* ------------------------------------------------------------ constru??es da mina */

function lookDir() {
  return new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
}

function placeLadder() {
  if (!started || curLevel === 0) { toast('S? dentro da mina', 1.2); return; }
  const d = lookDir();
  const hit = world.raycast(camera.position.x, camera.position.y, camera.position.z, d.x, d.y, d.z, 4.5);
  if (!hit) { toast('Mire numa parede', 1.2); return; }
  const cx = hit.x + hit.nx;
  const cy = hit.y + hit.ny;
  const cz = hit.z + hit.nz;
  if (world.isSolid(cx, cy, cz)) return;
  const key = cx + ',' + cy + ',' + cz;
  if (ladders.has(key)) return;
  ladders.add(key);
  const axis: 'x' | 'z' = Math.abs(hit.nx) > Math.abs(hit.nz) ? 'x' : 'z';
  r3d.placeLadder(cx, cy, cz, axis);
  sfx.dropItem();
  toast('Escada colocada (espa?o sobe, S desce)', 1.8);
}

function placeTorch() {
  if (!started || curLevel === 0) { toast('S? dentro da mina', 1.2); return; }
  const d = lookDir();
  const hit = world.raycast(camera.position.x, camera.position.y, camera.position.z, d.x, d.y, d.z, 4.5);
  if (!hit) { toast('Mire numa parede ou no ch?o', 1.2); return; }
  const cx = hit.x + hit.nx;
  const cy = hit.y + hit.ny;
  const cz = hit.z + hit.nz;
  if (world.isSolid(cx, cy, cz)) return;
  r3d.placeTorch(cx, cy, cz);
  sfx.dropItem();
  toast('Tocha acesa', 1.1);
}

function placeSupport() {
  if (!started || curLevel === 0) { toast('S? dentro da mina', 1.2); return; }
  const d = lookDir();
  const hit = world.raycast(camera.position.x, camera.position.y, camera.position.z, d.x, d.y, d.z, 5);
  if (!hit) { toast('Mire no ch?o ou na parede', 1.2); return; }
  const cx = hit.x + hit.nx;
  const cz = hit.z + hit.nz;
  if (world.isSolid(cx, Math.floor(hit.y), cz)) return;

  let floorY = Math.floor(player.pos.y) + 1;
  while (floorY > 1 && !world.isSolid(cx, floorY - 1, cz)) floorY--;
  let ceilY = floorY;
  while (ceilY < VY - 2 && !world.isSolid(cx, ceilY + 1, cz)) ceilY++;
  if (ceilY - floorY < 1) { toast('N?o cabe um pilar aqui', 1.4); return; }

  r3d.placeSupport(cx, floorY, cz, ceilY + 1);
  supports.push({ x: cx + 0.5, z: cz + 0.5 });

  // escora colocada a tempo segura o teto
  for (let i = collapses.length - 1; i >= 0; i--) {
    if (Math.hypot(collapses[i].x + 0.5 - (cx + 0.5), collapses[i].z + 0.5 - (cz + 0.5)) <= 7) {
      collapses.splice(i, 1);
      toast('Pilar segurou o teto!', 1.8);
    }
  }
  sfx.deposit();
  goalProgress('support', 1, true);
  toast('Pilar de sustenta??o fincado', 1.5);
}

/** tira o jogador de dentro da pedra */
function unstick() {
  const p = player.pos;
  if (!collides(p.x, p.y, p.z)) return;

  // 1) tenta sair andando (colisor de ?rvore/parede fina resolve na horizontal)
  for (let r = 0.6; r <= 2.4; r += 0.6) {
    for (let a2 = 0; a2 < 12; a2++) {
      const ang = (a2 / 12) * Math.PI * 2;
      const nx = p.x + Math.cos(ang) * r;
      const nz = p.z + Math.sin(ang) * r;
      if (!collides(nx, p.y, nz)) {
        p.x = nx;
        p.z = nz;
        player.vel.set(0, 0, 0);
        return;
      }
    }
  }

  // 2) depois tenta subir um ou dois blocos
  for (let dy = 1; dy <= 2; dy++) {
    if (!collides(p.x, p.y + dy, p.z)) {
      p.y += dy;
      player.vel.set(0, 0, 0);
      return;
    }
  }

  // 3) ?ltimo recurso: sobe 2 e sai na diagonal
  p.y += 2;
  for (let a2 = 0; a2 < 8; a2++) {
    const ang = (a2 / 8) * Math.PI * 2;
    const nx = p.x + Math.cos(ang) * 1.5;
    const nz = p.z + Math.sin(ang) * 1.5;
    if (!collides(nx, p.y, nz)) { p.x = nx; p.z = nz; break; }
  }
  player.vel.set(0, 0, 0);
}

function updateCollapses(dt: number) {
  for (let i = collapses.length - 1; i >= 0; i--) {
    const c = collapses[i];
    c.t -= dt;
    if (c.t > 0) continue;
    collapses.splice(i, 1);
    doCollapse(c.x, c.y, c.z);
  }
}

function updateRocks(dt: number) {
  for (let i = pendingRocks.length - 1; i >= 0; i--) {
    const r = pendingRocks[i];
    r.t -= dt;
    if (r.t > 0) continue;
    r3d.spawnDebris(r.x, r.y, r.z, r.c, 1, 2.1);
    pendingRocks.splice(i, 1);
  }
  for (let i = pendingDust.length - 1; i >= 0; i--) {
    const d = pendingDust[i];
    d.t -= dt;
    if (d.t > 0) continue;
    r3d.spawnDust(d.x, d.y, d.z, d.s);
    pendingDust.splice(i, 1);
  }
}

function doCollapse(x: number, y: number, z: number) {
  if (curLevel === 0) return;
  r3d.collapseFx(x + 0.5, y + 2.2, z + 0.5);

  // 1) levanta tudo que vai cair (sem mexer no mundo ainda)
  const R = 2.3;
  const cy = y + 2;
  const cells: { x: number; y: number; z: number; type: number }[] = [];
  for (let yy = y - 1; yy <= y + 4; yy++) {
    for (let zz = Math.floor(z - R); zz <= z + R; zz++) {
      for (let xx = Math.floor(x - R); xx <= x + R; xx++) {
        if (yy < 1 || yy >= VY - 1 || xx < 1 || xx >= VX - 1 || zz < 1 || zz >= VZ - 1) continue;
        if (Math.hypot(xx - x, yy - cy, zz - z) > R) continue;
        const t = world.get(xx, yy, zz);
        if (t === AIR || t === ROCK_BEDROCK) continue;
        cells.push({ x: xx, y: yy, z: zz, type: t });
      }
    }
  }
  if (!cells.length) return;

  // 2) remove em lote: um ?nico rebuild de malha
  r3d.removeBlocksBatch(world, cells);

  // 3) agenda os pedregulhos em cascata (um pouco de atraso entre eles)
  for (const c of cells) {
    if (pendingRocks.length > 44) break;
    pendingRocks.push({
      x: c.x, y: c.y, z: c.z,
      c: blockColor(c.type),
      t: Math.random() * 0.5,
    });
  }

  for (let i = dug.length - 1; i >= 0; i--) {
    if (Math.hypot(dug[i].x - (x + 0.5), dug[i].z - (z + 0.5)) < 5) dug.splice(i, 1);
  }

  // poeira em ondas, seguindo a queda
  for (let i = 0; i < 16; i++) {
    pendingDust.push({
      x: x + 0.5 + (Math.random() - 0.5) * 2.2,
      y: y + 1.8 + (Math.random() - 0.5) * 1.4,
      z: z + 0.5 + (Math.random() - 0.5) * 2.2,
      s: 1.4 + Math.random() * 1.1,
      t: Math.random() * 0.85,
    });
  }

  // 4) entulho s?lido no ch?o (tamb?m em lote)
  const rubbleCells: { x: number; y: number; z: number }[] = [];
  let rubble = 0;
  for (let tries = 0; tries < 30 && rubble < 6; tries++) {
    const ang = Math.random() * Math.PI * 2;
    const rr = Math.random() * 2.2;
    const rx = Math.floor(x + Math.cos(ang) * rr);
    const rz = Math.floor(z + Math.sin(ang) * rr);
    if (rx < 1 || rz < 1 || rx >= VX - 1 || rz >= VZ - 1) continue;
    let fy = Math.min(VY - 3, y + 2);
    while (fy > 1 && !world.isSolid(rx, fy, rz)) fy--;
    fy += 1;
    if (fy >= VY - 1) continue;
    if (world.isSolid(rx, fy, rz)) continue;
    const dxp = Math.abs(rx + 0.5 - player.pos.x);
    const dzp = Math.abs(rz + 0.5 - player.pos.z);
    const dyp = Math.abs(fy + 0.5 - player.pos.y);
    if (dxp < 0.95 && dzp < 0.95 && dyp < 1.9) continue;
    if (rubbleCells.some((c) => c.x === rx && c.y === fy && c.z === rz)) continue;
    rubbleCells.push({ x: rx, y: fy, z: rz });
    rubble++;
  }
  if (rubbleCells.length) r3d.setBlocksBatch(world, rubbleCells, ROCK_STONE);

  r3d.shake(0.42);
  sfx.breakRock(2);
  toast('O teto desabou!', 1.8);

  const dist = Math.hypot(player.pos.x - (x + 0.5), player.pos.y - (y + 1.2), player.pos.z - (z + 0.5));
  if (dist < 3.4) { die(); return; }
  unstick();
}

/* ------------------------------------------------------------ morte */

let dead = false;

function die() {
  if (dead) return;
  dead = true;
  mining = false;
  mineHit = null;
  mineT = 0;
  r3d.clearCrack();
  r3d.shake(0.7);
  sfx.breakRock(2);
  if (document.pointerLockElement) document.exitPointerLock();
  const el2 = document.getElementById('death');
  if (el2) el2.classList.add('show');
}

function respawn() {
  dead = false;
  const el2 = document.getElementById('death');
  if (el2) el2.classList.remove('show');
  for (let i = 0; i < pack.length; i++) pack[i] = 0;
  loadLevel(0);
  player.pos.set(17.4, SURFACE_Y, 24.6);
  player.vel.set(0, 0, 0);
  player.yaw = Math.PI / 2;
  camY = SURFACE_Y;
  updateHud();
  toast('Voc? voltou para a Casa da Mina. A mochila ficou na escava??o.', 3.2);
  lock();
}

let movingNow = false;

function updatePlayer(dt: number) {
  if (!started || paused || dead) return;

  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(-forward.z, 0, forward.x);

  const wish = new THREE.Vector3();
  if (keys['KeyW'] || keys['ArrowUp']) wish.add(forward);
  if (keys['KeyS'] || keys['ArrowDown']) wish.sub(forward);
  if (keys['KeyD'] || keys['ArrowRight']) wish.add(right);
  if (keys['KeyA'] || keys['ArrowLeft']) wish.sub(right);
  if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(SPEED);
  movingNow = wish.lengthSq() > 0.1;

  const accel = player.onGround ? 18 : 12;
  player.vel.x += (wish.x - player.vel.x) * Math.min(1, accel * dt);
  player.vel.z += (wish.z - player.vel.z) * Math.min(1, accel * dt);

  // escada: agarra quando a c?lula atual (ou a de cima) tem escada
  const lcx = Math.floor(player.pos.x);
  const lcz = Math.floor(player.pos.z);
  const lcy = Math.floor(player.pos.y + 0.3);
  const onLadder = curLevel > 0 &&
    (ladders.has(lcx + ',' + lcy + ',' + lcz) || ladders.has(lcx + ',' + (lcy + 1) + ',' + lcz));

  if (onLadder) {
    player.vel.y = 0;
    if (keys['Space']) player.vel.y = 4.4;
    else if (keys['KeyS'] || keys['ShiftLeft'] || keys['ArrowDown']) player.vel.y = -4.4;
    jumpBuf = 0;
    coyote = 0;
  } else {
    // coyote time + buffer de pulo: o salto responde mesmo com 1-2 quadros de atraso
    coyote = player.onGround ? 0.12 : Math.max(0, coyote - dt);
    jumpBuf = keys['Space'] ? 0.12 : Math.max(0, jumpBuf - dt);
    if (jumpBuf > 0 && coyote > 0) {
      player.vel.y = JUMP;
      jumpBuf = 0;
      coyote = 0;
      player.onGround = false;
    }
    player.vel.y -= GRAVITY * dt;
    if (player.vel.y < -40) player.vel.y = -40;
  }

  player.onGround = false;
  moveAxis('x', player.vel.x * dt);
  moveAxis('z', player.vel.z * dt);
  moveAxis('y', player.vel.y * dt);

  player.pos.x = Math.max(0.6, Math.min(VX - 0.6, player.pos.x));
  player.pos.z = Math.max(0.6, Math.min(VZ - 0.6, player.pos.z));
  if (player.pos.y < 1) { player.pos.y = 1; player.vel.y = 0; }

  // encaixe no ch?o: se o p? entrou um fio no bloco, sobe para o topo exato
  if (player.onGround) {
    const snap = Math.floor(player.pos.y) + 1;
    if (snap - player.pos.y < 0.02 && snap - player.pos.y > 0 && !collides(player.pos.x, snap, player.pos.z)) {
      player.pos.y = snap;
    }
  }

  // seguran?a: se o jogador ficou dentro de bloco s?lido, tira de l?
  if (collides(player.pos.x, player.pos.y, player.pos.z)) unstick();

  // passos
  const speed = Math.hypot(player.vel.x, player.vel.z);
  if (player.onGround && speed > 1.2) {
    stepDist += speed * dt;
    if (stepDist > 1.9) {
      stepDist = 0;
      const below = world.get(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.2), Math.floor(player.pos.z));
      sfx.footstep(below === 9 ? 'grass' : below <= 2 ? 'stone' : 'wood');
    }
  }

  // c?mera: sem balan?o; s? suaviza o degrau de 1 bloco
  camY += (player.pos.y - camY) * Math.min(1, dt * 26);
  camera.position.set(player.pos.x, camY + EYE, player.pos.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
}

/* ---------------------------------------------------------------- mineração */

function hardnessOf(t: number) {
  if (isOre(t)) return 0.32;
  return ROCKS[Math.min(2, Math.max(0, t))].hardness;
}

function updateMining(dt: number) {
  if (!started || paused || panelOpen || curLevel === 0) { r3d.clearCrack(); mineT = 0; return; }
  mineCd = Math.max(0, mineCd - dt);

  const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
  const hit = world.raycast(camera.position.x, camera.position.y, camera.position.z, dir.x, dir.y, dir.z, 5);

  if (!hit || hit.type === ROCK_BEDROCK) {
    r3d.clearCrack();
    mineHit = null;
    mineT = 0;
    return;
  }

  if (!mining) {
    r3d.clearCrack();
    mineHit = null;
    mineT = 0;
    return;
  }

  if (!mineHit || mineHit.x !== hit.x || mineHit.y !== hit.y || mineHit.z !== hit.z) {
    mineHit = { x: hit.x, y: hit.y, z: hit.z, type: hit.type };
    mineT = 0;
    sfx.dig(2);
  }

  const need = hardnessOf(hit.type) / PICKAXES[pickTier].power;
  mineT += dt;
  r3d.setCrack(hit.x, hit.y, hit.z, Math.min(0.99, mineT / need));

  chipT += dt;
  if (chipT > 0.16 && mineT > 0.05) {
    chipT = 0;
    r3d.spawnDebris(hit.x, hit.y, hit.z, blockColor(hit.type), 1);
  }

  if (mineT >= need && mineCd <= 0) {
    breakBlock(hit.x, hit.y, hit.z, hit.type);
    mineT = 0;
    mineCd = 0.06;
  }
}

function blockColor(t: number) {
  if (isOre(t)) return new THREE.Color(ORES[oreId(t)].color).getHex();
  if (t === 9) return 0x5b6b3a;
  return [0x7d5c3c, 0x5f6a72, 0x6b5560, 0x15151a][Math.min(3, Math.max(0, t))];
}

function breakBlock(x: number, y: number, z: number, type: number) {
  dug.push({ x: x + 0.5, y, z: z + 0.5, t: performance.now() });
  if (dug.length > 60) dug.shift();
  r3d.spawnDebris(x, y, z, blockColor(type));
  r3d.removeBlock(world, x, y, z);
  r3d.clearCrack();
  sfx.breakRock(isOre(type) ? 2 : Math.min(2, type));
  hitStop = 0.03;

  // desabamento: cavou sob uma laje grossa e sem pilar por perto
  if (curLevel > 0) {
    let mass = 0;
    for (let dy = 1; dy <= 6; dy++) if (world.isSolid(x, y + dy, z)) mass++;
    if (mass >= 2) {
      const px2 = x + 0.5;
      const pz2 = z + 0.5;
      // quantos blocos j? foram escavados nesse ponto (?rea de 3,6 blocos)
      const agora = performance.now();
      // volume escavado na vizinhan?a imediata (3x3x3): t?nel estreito n?o conta,
      // s? um sal?o / escava??o larga
      let escavado = 0;
      for (const d2 of dug) {
        if (agora - d2.t > 25000) continue;
        if (Math.abs(d2.x - px2) <= 2.1 && Math.abs(d2.y - y) <= 2.1 && Math.abs(d2.z - pz2) <= 2.1) escavado++;
      }
      const sup = supports.some((s2) => Math.hypot(s2.x - px2, s2.z - pz2) <= 7);
      if (!sup && escavado >= 5) {
        collapses.push({ x, y, z, t: 2.2 });
        r3d.shake(0.08);
        sfx.blocked();
        toast('O teto est? cedendo ? finque um pilar (G)!', 2.6);
      }
    }
  }

  if (isOre(type)) {
    const id = oreId(type);
    if (totalPack() < packCap()) {
      pack[id]++;
      if (id === 1) goalProgress('copper', 1, true);
      sfx.ore(ORES[id].pitch);
      toast(`+1 ${ORES[id].name}`, 0.9);
      updateHud();
    } else {
      toast('Mochila cheia — volte ao depósito', 1.6);
    }
  }
}

/* ---------------------------------------------------------------- prédios */

const BUILDINGS = {
  depot: { x: 11.6, z: 28.0, label: 'depositar minérios' },
  market: { x: 11.6, z: 21.2, label: 'vender minérios' },
  workshop: { x: 10.5, z: 24.6, label: 'bancada de melhorias' },
};

let nearBuilding: keyof typeof BUILDINGS | null = null;

function updateBuildings() {
  nearBuilding = null;
  if (curLevel !== 0) return;
  if (player.pos.y > SURFACE_Y + 3) return;
  let best = 2.5;
  for (const k of Object.keys(BUILDINGS) as (keyof typeof BUILDINGS)[]) {
    const b = BUILDINGS[k];
    const d = Math.hypot(player.pos.x - b.x, player.pos.z - b.z);
    if (d < best) { best = d; nearBuilding = k; }
  }
}

function updatePrompt() {
  let text = '';
  if (curLevel === 0) {
    if (nearBuilding) text = `E — ${BUILDINGS[nearBuilding].label}`;
  } else if (returnPortal) {
    text = 'Ande até o portal para voltar';
  } else if (returnHold > 0.05) {
    text = `Abrindo portal... ${Math.round(Math.min(1, returnHold) * 100)}%`;
  } else {
    text = 'Segure Q — portal de volta';
  }
  if (promptEl.textContent !== text) promptEl.textContent = text;
  promptEl.classList.toggle('show', text !== '' && started);
}

function interact() {
  if (!nearBuilding) return;
  if (nearBuilding === 'depot') depositAll();
  else if (nearBuilding === 'market') openPanel('market');
  else openPanel('shop');
}

function depositAll() {
  const total = totalPack();
  if (!total) { toast('Mochila vazia', 1.2); return; }
  for (let i = 0; i < pack.length; i++) { depot[i] += pack[i]; pack[i] = 0; }
  sfx.deposit();
  toast(`${total} minérios no depósito`, 2);
  if (!sellHintShown) {
    sellHintShown = true;
    window.setTimeout(() => toast('Entre no MERCADO para vender', 3.2), 2000);
  }
  updateHud();
}

/* ---------------------------------------------------------------- economia */

function mktPrice(i: number) { return Math.max(1, Math.round(ORES[i].value * mktIndex[i])); }

function tickMarket(dt: number) {
  mktTimer += dt;
  if (mktTimer < 0.5) return;
  mktTimer = 0;
  for (let i = 0; i < mktIndex.length; i++) {
    mktIndex[i] += (1 - mktIndex[i]) * 0.03;
    mktIndex[i] += (Math.random() - 0.5) * 0.05;
    mktIndex[i] = Math.max(0.35, Math.min(2.2, mktIndex[i]));
  }
  if (panelOpen === 'market') refreshPricesUI();
}

function refreshPricesUI() {
  if (panelOpen !== 'market') return;
  for (let i = 0; i < ORES.length; i++) {
    const p = elPanelBody.querySelector(`[data-price="${i}"]`) as HTMLElement | null;
    if (!p) continue;
    const price = mktPrice(i);
    p.textContent = '$' + price;
    p.className = price < ORES[i].value ? 'price down' : 'price';
  }
}

function sell(ore: number, n: number) {
  const qty = Math.min(n, depot[ore]);
  if (qty <= 0) return;
  const price = mktPrice(ore);
  const revenue = qty * price;
  depot[ore] -= qty;
  money += revenue;
  goalProgress('sell', revenue, true);
  mktIndex[ore] = Math.max(0.3, mktIndex[ore] - qty / MARKET_DEPTH[ore]);
  sfx.deposit();
  toast(`Vendeu ${qty} ${ORES[ore].name.toLowerCase()} por $${revenue}`, 2);
  renderPanel();
  updateHud();
}

function buyPick() {
  const next = PICKAXES[pickTier + 1];
  if (!next || money < next.cost) return;
  money -= next.cost;
  pickTier++;
  sfx.deposit();
  toast(`Comprou ${next.name}`, 2.2);
  renderPanel();
  updateHud();
}

function buyPack() {
  const next = PACKS[packTier + 1];
  if (!next || money < next.cost) return;
  money -= next.cost;
  packTier++;
  sfx.deposit();
  toast(`Comprou ${next.name}`, 2.2);
  renderPanel();
  updateHud();
}

function openPanel(kind: 'market' | 'shop') {
  panelOpen = kind;
  mining = false;
  for (const k in keys) keys[k] = false;
  document.exitPointerLock?.();
  elPanel.classList.add('show');
  renderPanel();
}

function closePanel() {
  panelOpen = null;
  elPanel.classList.remove('show');
}

function renderPanel() {
  if (!panelOpen) return;
  elPanelTitle.textContent = panelOpen === 'market' ? 'MERCADO' : 'OFICINA';

  if (panelOpen === 'market') {
    let html = '';
    for (let i = 0; i < ORES.length; i++) {
      const o = ORES[i];
      const p = mktPrice(i);
      const stock = depot[i];
      const cls = p < o.value ? 'price down' : 'price';
      html += `<div class="row">
        <div class="nm"><b>${o.name}</b><span>estoque ${stock} · base $${o.value}</span></div>
        <div class="${cls}" data-price="${i}">$${p}</div>
        <div class="btns">
          <button data-sell="${i}" data-n="1" ${stock ? '' : 'disabled'}>VENDER 1</button>
          <button data-sell="${i}" data-n="9999" ${stock ? '' : 'disabled'}>TUDO</button>
        </div>
      </div>`;
    }
    html += `<p class="panel-note">Vender muito de uma vez derruba o preço, e ele volta devagar.</p>`;
    elPanelBody.innerHTML = html;
  } else {
    const px = PICKAXES[pickTier + 1];
    const pk = PACKS[packTier + 1];
    let html = '';
    html += px
      ? `<div class="row"><div class="nm"><b>${px.name}</b><span>cava ${px.power}× mais rápido</span></div><div class="price">$${px.cost}</div><div class="btns"><button class="buy" data-buy="pick" ${money >= px.cost ? '' : 'disabled'}>COMPRAR</button></div></div>`
      : `<div class="row"><div class="nm"><b>Picareta no máximo</b><span>${PICKAXES[pickTier].name}</span></div><div class="price">—</div><div></div></div>`;
    html += pk
      ? `<div class="row"><div class="nm"><b>${pk.name}</b><span>mochila de ${pk.cap} unidades</span></div><div class="price">$${pk.cost}</div><div class="btns"><button class="buy" data-buy="pack" ${money >= pk.cost ? '' : 'disabled'}>COMPRAR</button></div></div>`
      : `<div class="row"><div class="nm"><b>Mochila no máximo</b><span>${PACKS[packTier].name}</span></div><div class="price">—</div><div></div></div>`;
    html += `<p class="panel-note">Dinheiro: $${money} · picareta: ${PICKAXES[pickTier].name}.</p>`;
    elPanelBody.innerHTML = html;
  }
}

elPanelBody.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest('button') as HTMLButtonElement | null;
  if (!b || b.disabled) return;
  if (b.dataset.sell !== undefined) sell(Number(b.dataset.sell), Number(b.dataset.n));
  else if (b.dataset.buy === 'pick') buyPick();
  else if (b.dataset.buy === 'pack') buyPack();
});

function dropOre(ore: number, n: number) {
  const qty = Math.min(n, pack[ore]);
  if (qty <= 0) return;
  pack[ore] -= qty;
  sfx.dropItem();
  toast(`Soltou ${qty} ${ORES[ore].name.toLowerCase()}`, 1.4);
  updateHud();
}

/* ---------------------------------------------------------------- hud */

let lastChipSig = '';

function drawMinimap() {
  if (!mmCanvas) return;
  const g = mmCanvas.getContext('2d');
  if (!g) return;
  const W = mmCanvas.width;
  const H = mmCanvas.height;
  const S = W / VX;

  g.fillStyle = '#070a0e';
  g.fillRect(0, 0, W, H);

  const y = Math.floor(player.pos.y);
  for (let z = 0; z < VZ; z++) {
    for (let x = 0; x < VX; x++) {
      const t = world.get(x, y, z);
      if (t !== -1) {
        g.fillStyle = t >= 4 && t <= 8 ? '#7d6130' : '#242a31';
        g.fillRect(x * S, z * S, S + 0.4, S + 0.4);
      } else if (world.isSolid(x, y - 1, z)) {
        g.fillStyle = '#12171d';
        g.fillRect(x * S, z * S, S + 0.4, S + 0.4);
      }
    }
  }

  // guia at? a descida: linha tracejada + anel pulsante
  if (curLevel > 0) {
    const down = world.portals.find((q) => q.kind === 'down');
    if (down) {
      const dx = (down.x + 0.5) * S;
      const dz = (down.z + 0.5) * S;
      const t = performance.now() * 0.002;
      g.save();
      g.setLineDash([3, 3]);
      g.strokeStyle = 'rgba(180,123,255,0.5)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(player.pos.x * S, player.pos.z * S);
      g.lineTo(dx, dz);
      g.stroke();
      g.setLineDash([]);
      g.strokeStyle = 'rgba(200,150,255,' + (0.55 + Math.sin(t) * 0.35).toFixed(2) + ')';
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(dx, dz, 4.5 + Math.sin(t) * 1.6, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
  }

  for (const p of allPortals()) {
    g.fillStyle = p.kind === 'return' ? '#63c2ff' : p.kind === 'down' ? '#b47bff' : '#6ee0c0';
    g.beginPath();
    g.arc((p.x + 0.5) * S, (p.z + 0.5) * S, 2.8, 0, Math.PI * 2);
    g.fill();
  }

  g.save();
  g.translate(player.pos.x * S, player.pos.z * S);
  g.rotate(-player.yaw);
  g.fillStyle = '#ffd166';
  g.beginPath();
  g.moveTo(0, -5);
  g.lineTo(3.4, 3.8);
  g.lineTo(0, 2);
  g.lineTo(-3.4, 3.8);
  g.closePath();
  g.fill();
  g.restore();
}


function updateHud() {
  const total = totalPack();
  elPackText.textContent = total + ' / ' + packCap();
  elPackFill.style.width = Math.min(100, (total / packCap()) * 100) + '%';
  elPackFill.style.background = total >= packCap() ? '#d9534f' : '#f2b93b';
  elDepth.textContent = curLevel * 40 + ' m';
  elLayer.textContent = levelName(curLevel);
  elMoney.textContent = '$' + money;
  elDepot.textContent = String(depot.reduce((a, b) => a + b, 0));

  const sig = pack.map((n, i) => (n ? i + ':' + n : '')).join('|');
  if (sig !== lastChipSig) {
    lastChipSig = sig;
    elChips.innerHTML = pack
      .map((n, i) => {
        if (!n) return '';
        const o = ORES[i];
        return `<span class="chip" data-ore="${i}" title="clique para soltar 1"><i style="background:${o.color};box-shadow:inset 0 0 0 1px ${o.rim}"></i>${o.name}<b>${n}</b></span>`;
      })
      .join('');
  }
}

/* ---------------------------------------------------------------- loop */

let last = performance.now();
let hudTimer = 0;
let fpsCount = 0;
let fpsLast = performance.now();
let pixelRatio = Math.min(1.5, window.devicePixelRatio || 1);
let lastPerfTune = 0;

function frame(now: number) {
  // contador de FPS (debug)
  fpsCount++;
  if (now - fpsLast >= 500) {
    const fps = Math.round((fpsCount * 1000) / (now - fpsLast));
    elFps.textContent = String(fps);
    fpsCount = 0;
    fpsLast = now;

    // resolu??o adaptativa: se n?o segura 60, baixa o pixel ratio (e devolve quando sobra)
    if (now - lastPerfTune > 1500 && fps > 0) {
      if (fps < 48 && pixelRatio > 0.85) {
        pixelRatio = Math.max(0.85, pixelRatio - 0.15);
        r3d.setPixelRatio(pixelRatio);
        lastPerfTune = now;
      } else if (fps > 58 && pixelRatio < 1.5) {
        pixelRatio = Math.min(1.5, pixelRatio + 0.05);
        r3d.setPixelRatio(pixelRatio);
        lastPerfTune = now;
      }
    }
  }

  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;

  if (hitStop > 0) {
    hitStop -= dt;
  } else {
    updatePlayer(dt);
    updateMining(dt);
    updateCollapses(dt);
    updateRocks(dt);
    updatePortals(dt);

    coordTimer -= dt;
    if (coordTimer <= 0) {
      coordTimer = 0.1;
      if (cX) cX.textContent = player.pos.x.toFixed(1);
      if (cY) cY.textContent = player.pos.y.toFixed(1);
      if (cZ) cZ.textContent = player.pos.z.toFixed(1);
      if (cT) {
        const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
        const hit = world.raycast(camera.position.x, camera.position.y, camera.position.z, dir.x, dir.y, dir.z, 14);
        cT.textContent = hit ? hit.x + ', ' + hit.y + ', ' + hit.z : '\u2014';
      }
      if (cDown) {
        const down = curLevel > 0 ? world.portals.find((q) => q.kind === 'down') : undefined;
        if (down) {
          const dd = Math.hypot(down.x + 0.5 - player.pos.x, down.z + 0.5 - player.pos.z);
          cDown.textContent = Math.round(dd) + ' m';
        } else {
          cDown.textContent = '—';
        }
      }
      if (cYaw) {
        let deg = (player.yaw * 180) / Math.PI;
        deg = ((deg % 360) + 360) % 360;
        cYaw.textContent = Math.round(deg) + '\u00b0';
      }
    }
    fireTimer -= dt;
    if (fireTimer <= 0) {
      fireTimer = 0.2;
      if (curLevel === 0) {
        const d2 = Math.hypot(player.pos.x - CAMPFIRE.x, player.pos.z - CAMPFIRE.z);
        sfx.setCampfire(Math.max(0, 1 - d2 / 9));
      } else {
        sfx.setCampfire(0);
      }
    }
    tickMarket(dt);
    updateBuildings();
    updatePrompt();
  }

  hudTimer += dt;
  if (hudTimer > 0.12) { hudTimer = 0; updateHud(); drawMinimap(); }

  r3d.render(dt, mining && !!mineHit, movingNow);
  loadSettings();
applySettings();
renderGoals();

requestAnimationFrame(frame);
}

r3d.resize(window.innerWidth, window.innerHeight);
r3d.setPortals(world.portals);
requestAnimationFrame(frame);

(window as unknown as Record<string, unknown>).__dw = {
  player, pack, depot, world, camera, get world2() { return world; },
  setYaw: (y: number) => { player.yaw = y; },
  setPitch: (p: number) => { player.pitch = p; },
  tp: (x: number, y: number, z: number) => { player.pos.set(x, y, z); player.vel.set(0, 0, 0); },
  mine: () => { mining = true; },
  unmine: () => { mining = false; },
  portals: () => allPortals(),
  enterLevel: (n: number) => loadLevel(n),
  level: () => curLevel,
  probe: () => {
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
    return world.raycast(camera.position.x, camera.position.y, camera.position.z, dir.x, dir.y, dir.z, 5);
  },
  keys: () => ({ q: !!keys['KeyQ'], hold: +returnHold.toFixed(2), lvl: curLevel, ret: !!returnPortal }),
  returnNow: () => { if (!returnPortal) openReturnPortal(); },
  hitAt: (x: number, y: number, z: number) => collides(x, y, z),
  forceCollapse: (delay = 0.2) => {
    const d = lookDir();
    const h2 = world.raycast(camera.position.x, camera.position.y, camera.position.z, d.x, d.y, d.z, 5);
    if (!h2) return false;
    collapses.push({ x: h2.x, y: h2.y, z: h2.z, t: delay });
    return true;
  },
  mineState: () => ({ dug: dug.length, collapses: collapses.length, supports: supports.length }),
  oreStats: (level: number) => {
    const w2 = new VoxelWorld('mine', level, 424242 + level);
    const c = [0, 0, 0, 0, 0];
    for (let i = 0; i < w2.data.length; i++) {
      const t = w2.data[i];
      if (t >= 4 && t <= 8) c[t - 4]++;
    }
    return c;
  },
  state: () => ({
    x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2), z: +player.pos.z.toFixed(2),
    level: curLevel, pack: totalPack(), depot: depot.reduce((a, b) => a + b, 0), money,
  }),
};
