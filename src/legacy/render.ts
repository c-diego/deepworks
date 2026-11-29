import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import {
  TILE_W, TILE_H, WALL_H, DEPOT, MARKET, WORKSHOP, GATE, ORES, ROCKS, CLIFF, GRASS, WOOD, BRASS, IRON, ROCK_AIR,
} from './config';
import { isoX, isoY, HW, HH } from './iso';
import type { Level } from './level';
import type { Player } from './player';
import type { Drop, Particle, FloatText } from './types';

const TAU = Math.PI * 2;
const BLOCK_H = Math.ceil(WALL_H * 2.9) + TILE_H;      // altura da textura de bloco
const BLOCK_FLOOR_Y = BLOCK_H - HH;                     // centro do diamante de base
const BLOCK_ANCHOR_Y = BLOCK_FLOOR_Y / BLOCK_H;

export interface Scene {
  level: Level;
  player: Player;
  cam: { x: number; y: number };
  drops: Drop[];
  particles: Particle[];
  texts: FloatText[];
  time: number;
  viewW: number;
  viewH: number;
  dpr: number;
  shake: number;
  cursor: { x: number; y: number } | null;
}

export interface Renderer {
  buildLevel(level: Level): void;
  refreshTile(level: Level, x: number, y: number): void;
  update(s: Scene): void;
  destroy(): void;
}

/* ---------------------------------------------------------------- cores */

function hex(c: string) { return parseInt(c.slice(1), 16); }

function hash(x: number, y: number) {
  return ((x * 73856093) ^ (y * 19349663)) >>> 0;
}

/* ---------------------------------------------------------------- texturas */

interface Tex { t: Texture; ax: number; ay: number }

function makeBlock(app: Application, top: string, left: string, right: string, h: number): Tex {
  const g = new Graphics();
  const y0 = BLOCK_FLOOR_Y;          // centro do diamante de base
  const yt = y0 - h;                 // centro do diamante do topo

  // face esquerda: aresta superior-esquerda do topo até a base
  g.poly([0, yt, HW, yt + HH, HW, y0 + HH, 0, y0]).fill(hex(left));
  // face direita
  g.poly([HW, yt + HH, TILE_W, yt, TILE_W, y0, HW, y0 + HH]).fill(hex(right));
  // topo (losango)
  g.poly([HW, yt - HH, TILE_W, yt, HW, yt + HH, 0, yt]).fill(hex(top));

  const t = app.renderer.generateTexture(g);
  g.destroy();
  return { t, ax: 0.5, ay: BLOCK_ANCHOR_Y };
}

function makeFloor(app: Application, color: string, edge: string, tufts: boolean): Tex {
  const g = new Graphics();
  g.poly([HW, 0, TILE_W, HH, HW, TILE_H, 0, HH]).fill(hex(color));
  g.poly([HW, 0, TILE_W, HH, HW, TILE_H, 0, HH]).stroke({ color: hex(edge), width: 1, alpha: 0.55 });

  if (tufts) {
    for (let k = 0; k < 3; k++) {
      const ox = 12 + ((k * 17) % 32);
      const oy = 9 + ((k * 11) % 12);
      g.moveTo(ox, oy).lineTo(ox - 1.6, oy - 4).stroke({ color: hex(GRASS.tuft), width: 1.4 });
      g.moveTo(ox + 1.2, oy).lineTo(ox + 2.6, oy - 5).stroke({ color: hex(GRASS.tuft), width: 1.4 });
    }
  }

  const t = app.renderer.generateTexture(g);
  g.destroy();
  return { t, ax: 0.5, ay: 0.5 };
}

function makeOre(app: Application, oreIndex: number): Tex {
  const ore = ORES[oreIndex];
  const W = 56, H = 44;
  const g = new Graphics();

  const glow = new Graphics();
  glow.circle(28, 24, 24).fill({ color: hex(ore.color), alpha: 0.38 });
  glow.circle(28, 24, 15).fill({ color: hex(ore.color), alpha: 0.42 });
  g.addChild(glow);

  const shards: [number, number, number, number][] = [
    [16, 27, 9, 15],
    [30, 20, 8, 13],
    [39, 31, 6.5, 9],
    [21, 33, 6, 8],
  ];
  for (let i = 0; i < shards.length; i++) {
    const [x, y, w, hh] = shards[i];
    const lean = (i % 3) - 1;
    g.poly([x + lean, y - hh, x + w, y, x + lean, y + hh * 0.55, x - w, y]).fill(hex(ore.color));
    g.poly([x + lean, y - hh, x + w, y, x + lean, y + hh * 0.55]).fill({ color: hex(ore.core), alpha: 0.55 });
    g.moveTo(x + lean, y - hh).lineTo(x - w, y).stroke({ color: hex(ore.rim), width: 0.9, alpha: 0.6 });
  }

  const t = app.renderer.generateTexture(g);
  g.destroy();
  return { t, ax: 0.5, ay: 0.5 };
}

function makeSupport(app: Application): Tex {
  const W = 20, H = 62;
  const g = new Graphics();
  // poste
  g.rect(7, 12, 7, 50).fill(hex(WOOD.left));
  g.rect(7, 12, 3, 50).fill(hex(WOOD.beam));
  g.rect(12, 12, 2, 50).fill(hex('#2a1c10'));
  // viga no topo
  g.poly([0, 14, 10, 6, 20, 12, 10, 20]).fill(hex(WOOD.beam));
  g.poly([0, 14, 10, 20, 10, 24, 0, 18]).fill(hex(WOOD.left));
  const t = app.renderer.generateTexture(g);
  g.destroy();
  return { t, ax: 0.5, ay: 56 / H };
}

function makeLamp(app: Application): Tex {
  const W = 44, H = 96;
  const g = new Graphics();
  const cx = 22, base = H - 6;
  g.ellipse(cx, base, 9, 4).fill({ color: 0x000000, alpha: 0.3 });
  g.rect(cx - 2, base - 52, 4, 52).fill(hex(BRASS.right));
  g.rect(cx - 2, base - 52, 1.5, 52).fill(hex(BRASS.top));
  g.rect(cx - 7, base - 56, 14, 4).fill(hex(BRASS.left));
  // lanterna
  g.rect(cx - 8, base - 78, 16, 20).fill(hex(IRON.right));
  g.rect(cx - 6, base - 76, 12, 16).fill({ color: 0xffc46a, alpha: 0.92 });
  g.poly([cx - 9, base - 78, cx + 9, base - 78, cx, base - 88]).fill(hex(BRASS.top));
  g.rect(cx - 2, base - 74, 4, 12).fill(hex(IRON.left));
  const t = app.renderer.generateTexture(g);
  g.destroy();
  return { t, ax: 0.5, ay: (base + 4) / H };
}

function makeGear(app: Application): Tex {
  const S = 60;
  const g = new Graphics();
  const cx = 30, cy = 40, r = 17;
  g.ellipse(cx, 54, 15, 6).fill({ color: 0x000000, alpha: 0.3 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const tx = cx + Math.cos(a) * (r + 5);
    const ty = cy + Math.sin(a) * (r + 5) * 0.86;
    g.poly([
      tx - 4, ty - 3, tx + 4, ty - 3, tx + 4, ty + 3, tx - 4, ty + 3,
    ]).fill(hex(BRASS.right));
  }
  g.circle(cx, cy, r).fill(hex(BRASS.top));
  g.circle(cx, cy, r - 2).fill(hex(BRASS.right));
  g.circle(cx, cy, 6).fill(hex(IRON.left));
  g.circle(cx - 5, cy - 6, 5).fill({ color: BRASS.light, alpha: 0.35 });
  const t = app.renderer.generateTexture(g);
  g.destroy();
  return { t, ax: 0.5, ay: 54 / S };
}

function makePipe(app: Application): Tex {
  const W = 64, H = 34;
  const g = new Graphics();
  g.ellipse(32, 26, 26, 6).fill({ color: 0x000000, alpha: 0.28 });
  g.roundRect(4, 14, 56, 11, 5).fill(hex(BRASS.right));
  g.roundRect(4, 14, 56, 5, 3).fill({ color: hex(BRASS.top), alpha: 0.85 });
  g.rect(12, 11, 6, 18).fill(hex(IRON.right));
  g.rect(46, 11, 6, 18).fill(hex(IRON.right));
  g.circle(32, 19, 2.6).fill(hex(BRASS.light));
  const t = app.renderer.generateTexture(g);
  g.destroy();
  return { t, ax: 0.5, ay: 26 / H };
}

function makeBoiler(app: Application): Tex {
  const W = 84, H = 120;
  const g = new Graphics();
  const cx = 42, base = H - 8;
  g.ellipse(cx, base, 24, 9).fill({ color: 0x000000, alpha: 0.32 });
  // corpo
  g.roundRect(cx - 20, base - 52, 40, 52, 6).fill(hex(IRON.right));
  g.roundRect(cx - 20, base - 52, 40, 18, 6).fill(hex(IRON.top));
  // faixas de latão
  g.rect(cx - 21, base - 40, 42, 5).fill(hex(BRASS.top));
  g.rect(cx - 21, base - 20, 42, 5).fill(hex(BRASS.top));
  // chaminé
  g.rect(cx + 6, base - 96, 9, 46).fill(hex(IRON.left));
  g.rect(cx + 4, base - 100, 13, 6).fill(hex(BRASS.left));
  // manômetro
  g.circle(cx - 6, base - 30, 7).fill(hex(BRASS.top));
  g.circle(cx - 6, base - 30, 5).fill(hex('#2a2118'));
  // rebites
  for (let i = 0; i < 5; i++) {
    g.circle(cx - 16 + i * 8, base - 46, 1.4).fill(hex(BRASS.light));
  }
  const t = app.renderer.generateTexture(g);
  g.destroy();
  return { t, ax: 0.5, ay: (base + 6) / H };
}

function makeWinch(app: Application): Tex {
  const W = 72, H = 96;
  const g = new Graphics();
  const base = H - 6;
  g.ellipse(36, base, 24, 8).fill({ color: 0x000000, alpha: 0.3 });
  g.rect(13, base - 46, 6, 46).fill(hex(WOOD.left));
  g.rect(53, base - 46, 6, 46).fill(hex(WOOD.left));
  g.rect(9, base - 52, 54, 8).fill(hex(WOOD.beam));
  g.roundRect(19, base - 38, 34, 18, 4).fill(hex(BRASS.right));
  g.roundRect(19, base - 38, 34, 6, 3).fill(hex(BRASS.top));
  g.rect(34, base - 20, 2.5, 16).fill(0x2a2a22);
  g.rect(28, base - 5, 15, 10).fill(hex(IRON.right));
  g.rect(28, base - 5, 15, 2).fill(hex(BRASS.top));
  g.rect(52, base - 34, 11, 3).fill(hex(BRASS.top));
  const t = app.renderer.generateTexture(g);
  g.destroy();
  return { t, ax: 0.5, ay: (base + 4) / H };
}

function makeGlow(app: Application) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,196,120,0.55)');
  grad.addColorStop(0.45, 'rgba(255,170,80,0.16)');
  grad.addColorStop(1, 'rgba(255,160,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return Texture.from(c);
}

function makeSoft(app: Application) {
  const g = new Graphics();
  for (let i = 8; i >= 1; i--) {
    g.circle(8, 8, i).fill({ color: 0xffffff, alpha: 0.14 });
  }
  const t = app.renderer.generateTexture(g);
  g.destroy();
  return t;
}

function makeTree(app: Application, s: number, tint: number): Tex {
  const W = 80, H = 120;
  const g = new Graphics();
  const baseY = H - 8;
  g.ellipse(40, baseY + 2, 15 * s, 7 * s).fill({ color: 0x000000, alpha: 0.30 });
  g.rect(40 - 2.4 * s, baseY - 26 * s, 4.8 * s, 26 * s).fill(0x4a3423);

  g.circle(40, baseY - 40 * s, 19 * s).fill(0x353f20);
  g.circle(40 - 11 * s, baseY - 32 * s, 13 * s).fill(0x3f4a26);
  g.circle(40 + 11 * s, baseY - 33 * s, 13 * s).fill(tint);
  g.circle(40 - 6 * s, baseY - 46 * s, 8 * s).fill({ color: 0x8a8a4e, alpha: 0.35 });

  const t = app.renderer.generateTexture(g);
  g.destroy();
  return { t, ax: 0.5, ay: (baseY + 6) / H };
}

function makeBoulder(app: Application): Tex {
  const W = 48, H = 40;
  const g = new Graphics();
  g.ellipse(24, 34, 11, 5).fill({ color: 0x000000, alpha: 0.28 });
  g.poly([15, 34, 20, 22, 29, 24, 33, 34]).fill(0x6d727d);
  g.poly([20, 22, 29, 24, 25, 28]).fill(0x8b909b);
  const t = app.renderer.generateTexture(g);
  g.destroy();
  return { t, ax: 0.5, ay: 34 / H };
}

function makeDrop(app: Application, oreIndex: number): Texture {
  const ore = ORES[oreIndex];
  const g = new Graphics();
  g.ellipse(12, 26, 8, 4).fill({ color: 0x000000, alpha: 0.4 });
  g.circle(12, 15, 9).fill({ color: hex(ore.color), alpha: 0.22 });
  g.poly([12, 8, 18, 17, 12, 23, 6, 17]).fill(hex(ore.color));
  g.poly([12, 8, 18, 17, 12, 23]).fill({ color: hex(ore.core), alpha: 0.6 });
  const t = app.renderer.generateTexture(g);
  g.destroy();
  return t;
}

function makeGate(app: Application): Tex {
  const W = 150, H = 150;
  const g = new Graphics();
  const cx = W / 2;
  const baseY = H - 30;
  const h = 74;
  const w = HW * 0.95;

  g.poly([cx - w, baseY, cx + w, baseY, cx + w, baseY - h, cx - w, baseY - h]).fill(0x07070c);
  // tocha interna
  g.circle(cx, baseY - 26, 16).fill({ color: 0xf2b93b, alpha: 0.14 });
  g.circle(cx, baseY - 26, 3).fill({ color: 0xffc45e, alpha: 0.8 });

  // moldura de ferro com cantoneiras de latão e rebites
  g.rect(cx - w - 7, baseY - h - 10, 9, h + 10).fill(hex(IRON.right));
  g.rect(cx + w - 2, baseY - h - 10, 9, h + 10).fill(hex(IRON.right));
  g.rect(cx - w - 8, baseY - h - 4, 11, 5).fill(hex(BRASS.top));
  g.rect(cx + w - 3, baseY - h - 4, 11, 5).fill(hex(BRASS.top));
  g.rect(cx - w - 10, baseY - h - 16, w * 2 + 20, 10).fill(hex(BRASS.right));
  g.rect(cx - w - 10, baseY - h - 16, w * 2 + 20, 3).fill(hex(BRASS.top));
  for (let i = 0; i < 7; i++) {
    g.circle(cx - w - 2, baseY - 18 - i * 11, 1.5).fill(hex(BRASS.light));
    g.circle(cx + w + 2, baseY - 18 - i * 11, 1.5).fill(hex(BRASS.light));
  }
  // manômetro sobre a porta
  g.circle(cx, baseY - h - 26, 9).fill(hex(BRASS.top));
  g.circle(cx, baseY - h - 26, 7).fill(hex('#241d14'));
  g.moveTo(cx, baseY - h - 26).lineTo(cx + 4, baseY - h - 30).stroke({ color: 0xffd166, width: 1.5 });

  // placa
  g.rect(cx - 34, baseY - h - 52, 68, 17).fill(hex(BRASS.top));
  g.rect(cx - 34, baseY - h - 52, 68, 3).fill(hex(BRASS.light));

  const label = new Text({
    text: 'MINA',
    style: { fontFamily: 'ui-monospace, monospace', fontSize: 11, fontWeight: '700', fill: 0x241a13 },
  });
  label.anchor.set(0.5);
  label.position.set(cx, baseY - h - 43);
  g.addChild(label);

  const t = app.renderer.generateTexture(g);
  const ax = 0.5;
  const ay = (baseY + 6) / H;
  g.destroy();
  return { t, ax, ay };
}

interface Rect { x: number; y: number; w: number; h: number }

function makeBuilding(
  app: Application,
  rect: Rect,
  title: string,
  roof: { top: string; left: string; right: string },
  wall: { left: string; right: string; top: string },
  emblem?: 'gear' | 'awning',
): Tex {
  const x0 = rect.x;
  const y0 = rect.y - 2;
  const w = rect.w;
  const h = rect.h + 2;

  const pts = (ox: number, oy: number, ww: number, hh2: number) => {
    const n = [isoX(ox, oy), isoY(ox, oy)];
    const e = [isoX(ox + ww, oy), isoY(ox + ww, oy)];
    const s = [isoX(ox + ww, oy + hh2), isoY(ox + ww, oy + hh2)];
    const wst = [isoX(ox, oy + hh2), isoY(ox, oy + hh2)];
    return { n, e, s, w: wst };
  };

  const c = pts(x0, y0, w, h);
  const minX = Math.min(c.n[0], c.e[0], c.s[0], c.w[0]) - 30;
  const maxX = Math.max(c.n[0], c.e[0], c.s[0], c.w[0]) + 30;
  const minY = Math.min(c.n[1], c.e[1], c.s[1], c.w[1]) - 120;
  const maxY = Math.max(c.n[1], c.e[1], c.s[1], c.w[1]) + 20;

  const g = new Graphics();
  const ox = -minX;
  const oy = -minY;
  const up = (p: number[], dy: number) => [p[0] + ox, p[1] + oy - dy];

  g.poly([c.s[0] + ox, c.s[1] + oy, c.w[0] + ox, c.w[1] + oy, ...up(c.w, 38), ...up(c.s, 38)]).fill(hex(wall.left));
  g.poly([c.e[0] + ox, c.e[1] + oy, c.s[0] + ox, c.s[1] + oy, ...up(c.s, 38), ...up(c.e, 38)]).fill(hex(wall.right));
  g.poly([...up(c.n, 38), ...up(c.e, 38), ...up(c.s, 38), ...up(c.w, 38)]).fill(hex(wall.top));

  const cx2 = c.n[0] + ox + (c.s[0] - c.n[0]) * 0.42;
  const cy2 = c.n[1] + oy + (c.s[1] - c.n[1]) * 0.42;
  g.rect(cx2 - 5, cy2 - 92, 10, 56).fill(hex(IRON.left));
  g.rect(cx2 - 7, cy2 - 96, 14, 6).fill(hex(BRASS.left));

  const r = pts(x0 - 0.6, y0 - 0.6, w + 1.2, h + 1.2);
  g.poly([r.s[0] + ox, r.s[1] + oy - 38, r.w[0] + ox, r.w[1] + oy - 38, ...up(r.w, 50), ...up(r.s, 50)]).fill(hex(roof.left));
  g.poly([r.e[0] + ox, r.e[1] + oy - 38, r.s[0] + ox, r.s[1] + oy - 38, ...up(r.s, 50), ...up(r.e, 50)]).fill(hex(roof.right));
  g.poly([...up(r.n, 50), ...up(r.e, 50), ...up(r.s, 50), ...up(r.w, 50)]).fill(hex(roof.top));
  g.poly([...up(r.n, 50), ...up(r.e, 50), ...up(r.s, 50), ...up(r.w, 50)]).stroke({ color: hex(BRASS.top), width: 2 });

  const dsx = c.s[0] + ox;
  const dsy = c.s[1] + oy;
  g.rect(dsx - 10, dsy - 26, 20, 26).fill(hex(IRON.left));

  if (emblem === 'gear') {
    const gx2 = dsx;
    const gy2 = dsy - 48;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      g.rect(gx2 + Math.cos(a) * 10 - 2, gy2 + Math.sin(a) * 10 - 2, 4, 4).fill(hex(BRASS.top));
    }
    g.circle(gx2, gy2, 9).fill(hex(BRASS.right));
    g.circle(gx2, gy2, 3.5).fill(hex(IRON.left));
  } else if (emblem === 'awning') {
    for (let i = 0; i < 4; i++) {
      g.rect(dsx - 22 + i * 12, dsy - 36, 6, 11).fill(i % 2 ? hex('#8a6a3a') : hex('#c9a227'));
    }
  }

  g.rect(dsx - 30, dsy - 70, 60, 15).fill(hex(BRASS.top));
  g.rect(dsx - 30, dsy - 70, 60, 3).fill(hex(BRASS.light));

  const label = new Text({
    text: title,
    style: { fontFamily: 'ui-monospace, monospace', fontSize: 10, fontWeight: '700', fill: 0x241a13 },
  });
  label.anchor.set(0.5);
  label.position.set(dsx, dsy - 62);
  g.addChild(label);

  const t = app.renderer.generateTexture(g);
  const ax = dsx / (maxX - minX);
  const ay = dsy / (maxY - minY);
  g.destroy();
  return { t, ax, ay };
}

function makeDepot(app: Application): Tex {
  return makeBuilding(app, DEPOT, 'DEP?SITO',
    { top: '#6d7780', left: '#262421', right: '#3a3833' },
    { left: '#332b22', right: '#4a3d30', top: '#5f5040' });
}

function makeMarket(app: Application): Tex {
  return makeBuilding(app, MARKET, 'MERCADO',
    { top: '#8a6a3a', left: '#2e2415', right: '#4a3a22' },
    { left: '#3a2f1e', right: '#5a4730', top: '#7a6240' },
    'awning');
}

function makeWorkshop(app: Application): Tex {
  return makeBuilding(app, WORKSHOP, 'OFICINA',
    { top: '#5a6068', left: '#1f2327', right: '#333a41' },
    { left: '#2b2f34', right: '#3f464d', top: '#4f565d' },
    'gear');
}

/* ---------------------------------------------------------------- renderer */

export async function createRenderer(): Promise<Renderer> {
  const app = new Application();
  await app.init({
    background: '#05060a',
    resizeTo: window,
    antialias: true,
    resolution: Math.min(2, window.devicePixelRatio || 1),
    autoDensity: true,
  });

  const view = app.canvas as HTMLCanvasElement;
  view.id = 'game';
  view.style.position = 'fixed';
  view.style.inset = '0';
  document.body.insertBefore(view, document.body.firstChild);

  const light = document.createElement('canvas');
  light.id = 'light';
  document.body.appendChild(light);

  const scene = new Container();
  scene.sortableChildren = true;
  app.stage.addChild(scene);

  // texturas
  const blockTex: Tex[] = [
    makeBlock(app, ROCKS[0].top, ROCKS[0].left, ROCKS[0].right, WALL_H),
    makeBlock(app, ROCKS[1].top, ROCKS[1].left, ROCKS[1].right, WALL_H),
    makeBlock(app, ROCKS[2].top, ROCKS[2].left, ROCKS[2].right, WALL_H),
    makeBlock(app, ROCKS[3].top, ROCKS[3].left, ROCKS[3].right, WALL_H),
  ];
  const cliffTex: Tex[] = [
    makeBlock(app, CLIFF.top, CLIFF.left, CLIFF.right, WALL_H * 0.65),
    makeBlock(app, CLIFF.top, CLIFF.left, CLIFF.right, WALL_H * 1.6),
    makeBlock(app, '#a7acb8', CLIFF.left, CLIFF.right, WALL_H * 2.55),
  ];
  const floorTex = {
    grass: [makeFloor(app, GRASS.floor, GRASS.edge, true), makeFloor(app, '#45753a', GRASS.edge, true)],
    depot: makeFloor(app, '#7f6a48', '#5c4a30', false),
    mine: new Map<number, Tex>(),
  };
  const oreTex = ORES.map((_, i) => makeOre(app, i));
  const dropTex = ORES.map((_, i) => makeDrop(app, i));
  const softTex = makeSoft(app);
  const treeTex = [makeTree(app, 0.9, 0x356433), makeTree(app, 1.15, 0x3d7038), makeTree(app, 1.0, 0x2f5f31)];
  const boulderTex = makeBoulder(app);
  const supportTex = makeSupport(app);
  const lampTex = makeLamp(app);
  const gearTex = makeGear(app);
  const pipeTex = makePipe(app);
  const boilerTex = makeBoiler(app);
  const winchTex = makeWinch(app);
  const glowTex = makeGlow(app);
  const gateTex = makeGate(app);
  const depotTex = makeDepot(app);
  const marketTex = makeMarket(app);
  const workshopTex = makeWorkshop(app);

  const floorByLevel = new Map<number, Tex>();

  /* ------------------------------------------------------------ construção */

  const tileSprites = new Map<number, Sprite>();
  const oreSprites = new Map<number, Sprite>();
  let propCount = 0;
  let faded: Sprite[] = [];

  function clearScene() {
    for (const [, s] of tileSprites) s.destroy();
    for (const [, s] of oreSprites) s.destroy();
    tileSprites.clear();
    oreSprites.clear();
    propCount = 0;
    // remove tudo que não é tile estático (props/entidades são recriados no update)
    for (let i = scene.children.length - 1; i >= 0; i--) {
      const c = scene.children[i];
      if ((c as Sprite).label === 'static') scene.removeChild(c);
    }
  }

  function floorOf(level: Level): Tex {
    if (level.def.kind === 'surface') return floorTex.grass[hash(level.index, 7) % 2];
    let f = floorByLevel.get(level.index);
    if (!f) {
      f = makeFloor(app, level.def.floor, level.def.floor, false);
      floorByLevel.set(level.index, f);
    }
    return f;
  }

  function addStatic(sprite: Sprite, x: number, y: number, layer: number) {
    sprite.label = 'static';
    sprite.zIndex = (x + y) * 10 + layer;
    scene.addChild(sprite);
  }

  function buildTile(level: Level, x: number, y: number) {
    const i = level.idx(x, y);
    const r = level.rock[i];
    const sx = isoX(x, y);
    const sy = isoY(x, y);

    if (r === ROCK_AIR) {
      const shop =
        level.index === 0 &&
        ((x >= DEPOT.x && x < DEPOT.x + DEPOT.w && y >= DEPOT.y && y < DEPOT.y + DEPOT.h) ||
          (x >= MARKET.x && x < MARKET.x + MARKET.w && y >= MARKET.y && y < MARKET.y + MARKET.h) ||
          (x >= WORKSHOP.x && x < WORKSHOP.x + WORKSHOP.w && y >= WORKSHOP.y && y < WORKSHOP.y + WORKSHOP.h));
      const f = shop ? floorTex.depot : floorOf(level);
      const s = new Sprite(f.t);
      s.anchor.set(f.ax, f.ay);
      s.position.set(sx, sy);
      addStatic(s, x, y, 0);
      tileSprites.set(i, s);

      // escoras de madeira nas galerias
      if (level.def.kind === 'mine') {
        const hsh = hash(x, y);
        const post = (px: number, py: number) => {
          const sp = new Sprite(supportTex.t);
          sp.label = 'static';
          sp.anchor.set(supportTex.ax, supportTex.ay);
          sp.position.set(px, py);
          sp.zIndex = (x + y + 1) * 10 + 5;
          scene.addChild(sp);
        };
        if (level.isSolid(x + 1, y) && hsh % 2 === 0) post(sx + HW * 0.5, sy + HH * 0.5);
        if (level.isSolid(x, y + 1) && (hsh >> 4) % 2 === 0) post(sx - HW * 0.5, sy + HH * 0.5);
      }
    } else {
      let tex: Tex;
      if (level.def.kind === 'surface') {
        const e = level.elevAt(x, y);
        tex = cliffTex[Math.min(2, e)];
      } else {
        tex = blockTex[Math.min(3, Math.max(0, r))];
      }
      const s = new Sprite(tex.t);
      s.anchor.set(tex.ax, tex.ay);
      s.position.set(sx, sy);
      addStatic(s, x, y, 0);
      tileSprites.set(i, s);
    }

    const o = level.ore[i];
    if (o >= 0) {
      const s = new Sprite(oreTex[o].t);
      s.anchor.set(0.5, 0.5);
      s.position.set(sx, sy - WALL_H);
      addStatic(s, x, y, 1);
      oreSprites.set(i, s);
    }
  }

  function buildLevel(level: Level) {
    clearScene();
    for (let y = 0; y < level.h; y++) {
      for (let x = 0; x < level.w; x++) buildTile(level, x, y);
    }

    if (level.index === 0) {
      const g = new Sprite(gateTex.t);
      g.anchor.set(gateTex.ax, gateTex.ay);
      g.position.set(isoX(GATE.x, GATE.y), isoY(GATE.x, GATE.y));
      addStatic(g, GATE.x, GATE.y, 2);

      const buildings: [Tex, Rect][] = [
        [depotTex, DEPOT],
        [marketTex, MARKET],
        [workshopTex, WORKSHOP],
      ];
      for (const [tex, rect] of buildings) {
        const d = new Sprite(tex.t);
        d.anchor.set(tex.ax, tex.ay);
        d.position.set(isoX(rect.x + rect.w / 2, rect.y + rect.h / 2), isoY(rect.x + rect.w / 2, rect.y + rect.h / 2));
        addStatic(d, rect.x + rect.w, rect.y + rect.h, 0);
      }
    }

    for (const t of level.trees) {
      const tex = treeTex[Math.abs(t.x * 7 + t.y * 13) % treeTex.length];
      const s = new Sprite(tex.t);
      s.anchor.set(tex.ax, tex.ay);
      s.position.set(isoX(t.x, t.y), isoY(t.x, t.y));
      addStatic(s, t.x, t.y, 2);
      propCount++;
    }
    for (const b of level.boulders) {
      const s = new Sprite(boulderTex.t);
      s.anchor.set(boulderTex.ax, boulderTex.ay);
      s.position.set(isoX(b.x, b.y), isoY(b.x, b.y));
      addStatic(s, b.x, b.y, 1);
      propCount++;
    }

    const decoTex = { lamp: lampTex, gear: gearTex, pipe: pipeTex, boiler: boilerTex } as const;
    for (const d of level.deco) {
      const tex = decoTex[d.kind];
      const s = new Sprite(tex.t);
      s.anchor.set(tex.ax, tex.ay);
      s.position.set(isoX(d.x, d.y), isoY(d.x, d.y));
      s.scale.set(d.s);
      addStatic(s, d.x, d.y, 2);
    }

    for (let i = 0; i < level.hoist.length; i++) {
      if (level.hoist[i] !== 1) continue;
      const x = i % level.w;
      const y = Math.floor(i / level.w);
      const s = new Sprite(winchTex.t);
      s.anchor.set(winchTex.ax, winchTex.ay);
      s.position.set(isoX(x, y), isoY(x, y));
      addStatic(s, x, y, 2);
    }
    void propCount;
  }

  function refreshTile(level: Level, x: number, y: number) {
    const i = level.idx(x, y);
    tileSprites.get(i)?.destroy();
    tileSprites.delete(i);
    oreSprites.get(i)?.destroy();
    oreSprites.delete(i);
    buildTile(level, x, y);
  }

  /* ------------------------------------------------------------ entidades */

  const playerG = new Graphics();
  playerG.zIndex = 1;
  scene.addChild(playerG);

  const cursorG = new Graphics();
  cursorG.zIndex = 90000;
  scene.addChild(cursorG);

  const digG = new Graphics();
  digG.zIndex = 80000;
  scene.addChild(digG);

  // halo quente de lampião (steampunk)
  const glow = new Sprite(glowTex);
  glow.anchor.set(0.5);
  glow.blendMode = 'add';
  glow.width = 640;
  glow.height = 640;
  glow.alpha = 0.5;
  glow.zIndex = 95000;
  scene.addChild(glow);

  const dropSprites: Sprite[] = [];
  const partSprites: Sprite[] = [];
  const textObjs: Text[] = [];

  function ensureText(i: number) {
    while (textObjs.length <= i) {
      const t = new Text({
        text: '',
        style: {
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: 13,
          fontWeight: '700',
          fill: 0xffffff,
          stroke: { color: 0x000000, width: 3 },
        },
      });
      t.anchor.set(0.5);
      scene.addChild(t);
      textObjs.push(t);
    }
    return textObjs[i];
  }

  /* ------------------------------------------------------------ frame */

  const lctx = light.getContext('2d')!;

  function update(s: Scene) {
    const { viewW, viewH, dpr } = s;
    const shx = s.shake > 0 ? (Math.random() - 0.5) * s.shake : 0;
    const shy = s.shake > 0 ? (Math.random() - 0.5) * s.shake : 0;

    scene.x = Math.round(viewW / 2 - s.cam.x + shx);
    scene.y = Math.round(viewH / 2 - s.cam.y + shy);

    // rachaduras no bloco sendo cavado
    digG.clear();
    if (s.player.dig) {
      const d = s.player.dig;
      const t = s.player.digProgress;
      const sx = isoX(d.x, d.y);
      const sy = isoY(d.x, d.y) - WALL_H;
      const k = 0.35 + t * 0.65;
      const crack = (x1: number, y1: number, x2: number, y2: number) => {
        digG.moveTo(sx + x1 * k, sy + y1 * k).lineTo(sx + x2 * k, sy + y2 * k);
      };
      crack(0, 0, -9, 6);
      crack(0, 0, 8, -7);
      crack(0, 0, 3, 9);
      crack(-9, 6, -13, 4);
      crack(8, -7, 12, -10);
      digG.stroke({ color: 0x000000, width: 2, alpha: 0.55 * t });
      digG
        .poly([sx, sy - HH, sx + HW, sy, sx, sy + HH, sx - HW, sy])
        .stroke({ color: 0xffd166, width: 1.5, alpha: 0.15 + 0.35 * t });
    }

    // jogador
    drawPlayer(playerG, s);
    glow.position.set(isoX(s.player.rx, s.player.ry), isoY(s.player.rx, s.player.ry) - 26);

    // esmaece as paredes à frente do jogador (escurece, não clareia)
    for (const sp of faded) { sp.alpha = 1; sp.tint = 0xffffff; }
    faded = [];
    const lv = s.level;
    const front: [number, number][] = [
      [Math.round(s.player.gx) + 1, Math.round(s.player.gy)],
      [Math.round(s.player.gx), Math.round(s.player.gy) + 1],
    ];
    let topZ = 0;
    for (const [fx, fy] of front) {
      if (!lv.isSolid(fx, fy)) continue;
      const sp = tileSprites.get(lv.idx(fx, fy));
      if (sp) {
        sp.alpha = 0.55;
        sp.tint = 0x6a6a6a;
        faded.push(sp);
        topZ = Math.max(topZ, sp.zIndex);
      }
    }
    if (faded.length) playerG.zIndex = topZ + 1;

    // cursor
    cursorG.clear();
    if (s.cursor) {
      const c = s.cursor;
      const solid = s.level.isSolid(c.x, c.y);
      const sx = isoX(c.x, c.y);
      const sy = isoY(c.x, c.y) - (solid ? WALL_H : 0);
      cursorG
        .poly([sx, sy - HH, sx + HW, sy, sx, sy + HH, sx - HW, sy])
        .stroke({ color: solid ? 0xffb347 : 0xffd166, width: 2, alpha: 0.9 });
      if (!solid) {
        cursorG.circle(sx, sy, 2.5).fill({ color: 0xffd166, alpha: 0.7 });
      }
    }

    // drops
    let di = 0;
    for (const d of s.drops) {
      let sp = dropSprites[di];
      if (!sp) {
        sp = new Sprite(dropTex[0]);
        sp.anchor.set(0.5, 1);
        scene.addChild(sp);
        dropSprites.push(sp);
      }
      sp.texture = dropTex[d.ore];
      sp.visible = true;
      sp.position.set(isoX(d.x, d.y), isoY(d.x, d.y) + 4);
      sp.zIndex = (d.x + d.y) * 10 + 2;
      di++;
    }
    for (let i = di; i < dropSprites.length; i++) dropSprites[i].visible = false;

    // partículas
    let pi = 0;
    for (const p of s.particles) {
      let sp = partSprites[pi];
      if (!sp) {
        sp = new Sprite(softTex);
        sp.anchor.set(0.5);
        scene.addChild(sp);
        partSprites.push(sp);
      }
      sp.visible = true;
      sp.tint = hex(p.color);
      sp.alpha = Math.max(0, p.life / p.maxLife);
      sp.position.set(p.x, p.y);
      sp.width = p.size * 2.4;
      sp.height = p.size * 2.4;
      sp.zIndex = 99999;
      pi++;
    }
    for (let i = pi; i < partSprites.length; i++) partSprites[i].visible = false;

    // textos
    let ti = 0;
    for (const t of s.texts) {
      const o = ensureText(ti);
      o.visible = true;
      o.text = t.text;
      o.style.fill = hex(t.color);
      o.alpha = Math.min(1, (t.life / t.maxLife) * 1.8);
      o.position.set(t.x, t.y);
      o.zIndex = 100000;
      ti++;
    }
    for (let i = ti; i < textObjs.length; i++) textObjs[i].visible = false;

    drawLight(s, lctx, light);
  }

  function drawPlayer(g: Graphics, s: Scene) {
    const p: Player = s.player;
    g.clear();
    g.position.set(isoX(p.rx, p.ry), isoY(p.rx, p.ry) + 4);
    g.zIndex = (p.rx + p.ry) * 10 + 3;

    const bob = p.moving ? Math.sin(p.animT * 26) * 0.9 : Math.sin(s.time * 2) * 0.4;
    const legPhase = p.moving ? Math.sin(p.animT * 26) * 2.6 : 0;
    const sc = 1.7;

    g.ellipse(0, 1, 9.5 * sc, 4.2 * sc).fill({ color: 0x000000, alpha: 0.42 });

    g.rect(-6 * sc + legPhase * 0.4, -12 * sc, 4.6 * sc, 12 * sc).fill(0x3d5875);
    g.rect(1.6 * sc - legPhase * 0.4, -12 * sc, 4.6 * sc, 12 * sc).fill(0x3d5875);
    g.rect(-6.4 * sc + legPhase * 0.4, -3 * sc, 5.6 * sc, 3 * sc).fill(0x22303d);
    g.rect(1.2 * sc - legPhase * 0.4, -3 * sc, 5.6 * sc, 3 * sc).fill(0x22303d);

    g.roundRect(-8.5 * sc, (-27 + bob) * sc, 17 * sc, 16 * sc, 4 * sc).fill(0xc9552e);
    g.rect(-8.5 * sc, (-15 + bob) * sc, 17 * sc, 3 * sc).fill(0xa8451f);
    g.rect(-3 * sc, (-14 + bob) * sc, 6 * sc, 5 * sc).fill(0x7d3520);

    g.circle(p.facing * sc, (-33 + bob) * sc, 6.4 * sc).fill(0xe8c39e);

    g.arc(p.facing * sc, (-32 + bob) * sc, 6.1 * sc, Math.PI * 0.15, Math.PI * 0.85).fill(0x6b4a34);

    // óculos de latão
    g.circle(p.facing * 2.6 * sc, (-34.4 + bob) * sc, 2.6 * sc).fill(hex(BRASS.top));
    g.circle(p.facing * 2.6 * sc, (-34.4 + bob) * sc, 1.9 * sc).fill(0x2b3a45);
    g.circle(p.facing * 2.6 * sc - 0.5 * sc, (-35 + bob) * sc, 0.8 * sc).fill(0xbfe9ff);

    g.arc(p.facing * sc, (-35 + bob) * sc, 7 * sc, Math.PI * 1.02, Math.PI * 1.98).fill(0xf2c14e);
    g.rect(-6.6 * sc, (-35.6 + bob) * sc, 13.2 * sc, 2.4 * sc).fill(0xf2c14e);
    g.circle(p.facing * 5.4 * sc, (-34.4 + bob) * sc, 1.7 * sc).fill(0xfff3b0);

    let ang = p.facing > 0 ? -0.5 : Math.PI + 0.5;
    if (p.dig) ang += Math.sin(p.digProgress * Math.PI * 5) * 0.7;
    const hx = p.facing * 7 * sc;
    const hy = (-21 + bob) * sc;
    const dx = Math.cos(ang * p.facing) * 13 * sc;
    const dy = Math.sin(ang * p.facing) * 13 * sc;
    g.moveTo(hx, hy).lineTo(hx + dx, hy + dy).stroke({ color: 0x8b5e34, width: 2.8 * sc });
    g.moveTo(hx + dx * 0.62, hy + dy * 0.62)
      .lineTo(hx + dx * 1.45 + p.facing * 6, hy + dy * 1.45)
      .stroke({ color: 0x9aa7b5, width: 3.6 * sc });
  }

  function drawLight(s: Scene, c: CanvasRenderingContext2D, cv: HTMLCanvasElement) {
    const amb = s.level.def.ambient;
    const pw = Math.round(s.viewW * s.dpr);
    const ph = Math.round(s.viewH * s.dpr);
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
      cv.style.width = s.viewW + 'px';
      cv.style.height = s.viewH + 'px';
      cv.style.position = 'fixed';
      cv.style.left = '0';
      cv.style.top = '0';
      cv.style.pointerEvents = 'none';
    }
    if (amb <= 0.005) {
      if (cv.style.display !== 'none') cv.style.display = 'none';
      return;
    }
    cv.style.display = 'block';

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, pw, ph);
    c.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);

    c.fillStyle = `rgba(4,6,11,${amb})`;
    c.fillRect(0, 0, s.viewW, s.viewH);
    c.globalCompositeOperation = 'destination-out';

    const px = s.viewW / 2 + (isoX(s.player.rx, s.player.ry) - s.cam.x);
    const py = s.viewH / 2 + (isoY(s.player.rx, s.player.ry) - s.cam.y);

    const g = c.createRadialGradient(px, py, 0, px, py, 250);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.45, 'rgba(0,0,0,0.92)');
    g.addColorStop(0.72, 'rgba(0,0,0,0.4)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(px, py, 250, 0, TAU);
    c.fill();

    c.globalCompositeOperation = 'source-over';
  }

  function destroy() {
    app.destroy(true, { children: true });
  }

  return { buildLevel, refreshTile, update, destroy };
}
