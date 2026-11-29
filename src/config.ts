// Constantes do jogo isométrico — tema steampunk.

export const LEVEL_W = 40;
export const LEVEL_H = 40;
export const LEVEL_COUNT = 10;

// Projeção isométrica 2:1
export const TILE_W = 56;
export const TILE_H = 28;
export const WALL_H = 34;

export const PACK_CAPACITY = 30;
export const PICK_POWER = 1;
export const STEP_TIME = 0.11;

export const ROCK_AIR = -1;
export const ROCK = { Dirt: 0, Stone: 1, Granite: 2, Bedrock: 3 } as const;

export interface RockDef {
  name: string;
  hardness: number;
  top: string;
  left: string;
  right: string;
  chip: string;
}

// terra queimada, xisto, minério de ferro escuro
export const ROCKS: RockDef[] = [
  { name: 'Terra',   hardness: 0.12, top: '#7d5c3c', left: '#3a2a1c', right: '#553d27', chip: '#7d5c3c' },
  { name: 'Xisto',   hardness: 0.30, top: '#5f6a72', left: '#252b31', right: '#3a434b', chip: '#5f6a72' },
  { name: 'Granito', hardness: 0.90, top: '#6b5560', left: '#251b22', right: '#3d2e38', chip: '#7d6270' },
  { name: 'Rocha-mãe', hardness: Infinity, top: '#15151a', left: '#050507', right: '#0a0a0e', chip: '#222222' },
];

// a montanha vista de fora: pedra quente com veios de ferrugem
export const CLIFF = { top: '#8a8177', left: '#332e2a', right: '#564e47' };
// campo seco, capim dourado
export const GRASS = { floor: '#55522e', tuft: '#8f8a4a', edge: '#3f3d22' };
// madeira escura e latão
export const WOOD = { top: '#7a5a38', left: '#33241a', right: '#4f3927', beam: '#8a6642' };
export const BRASS = { top: '#c9a227', left: '#6b5216', right: '#94781f', light: '#ffe08a' };
export const IRON = { top: '#6d7780', left: '#22282d', right: '#3c454d' };

export interface OreDef {
  id: number;
  key: string;
  name: string;
  color: string;
  core: string;
  rim: string;
  pitch: number;
  value: number;
  min: number;
  max: number;
}

export const ORES: OreDef[] = [
  { id: 0, key: 'coal',   name: 'Carvão',  color: '#35353d', core: '#5b5b66', rim: '#b8b8c4', pitch: 196, value: 10,  min: 1, max: 3 },
  { id: 1, key: 'copper', name: 'Cobre',   color: '#b87333', core: '#e8a05e', rim: '#ffd0a0', pitch: 294, value: 22,  min: 1, max: 3 },
  { id: 2, key: 'iron',   name: 'Ferro',   color: '#7e8892', core: '#b3bfc9', rim: '#e6eef6', pitch: 392, value: 40,  min: 1, max: 3 },
  { id: 3, key: 'brass',  name: 'Latão',   color: '#c9a227', core: '#f5d05a', rim: '#fff3b8', pitch: 523, value: 85,  min: 1, max: 2 },
  { id: 4, key: 'aether', name: 'Éter',    color: '#3fa8a0', core: '#7fe3d8', rim: '#d4fff9', pitch: 659, value: 180, min: 1, max: 2 },
];

export type LevelKind = 'surface' | 'mine';

export interface LevelDef {
  name: string;
  depth: number;
  rock: number;
  mix: number;
  ores: [number, number];
  ambient: number;
  floor: string;
  kind: LevelKind;
}

export const LEVELS: LevelDef[] = [
  { name: 'Superfície',      depth: 0,   rock: ROCK.Dirt,    mix: 0.0,  ores: [0, 1], ambient: 0.0,  floor: GRASS.floor, kind: 'surface' },
  { name: 'Galeria',         depth: 20,  rock: ROCK.Dirt,    mix: 0.35, ores: [0, 1], ambient: 0.34, floor: '#3d2c1d', kind: 'mine' },
  { name: 'Poço',            depth: 45,  rock: ROCK.Stone,   mix: 0.35, ores: [1, 2], ambient: 0.50, floor: '#272d32', kind: 'mine' },
  { name: 'Forja',           depth: 75,  rock: ROCK.Granite, mix: 0.15, ores: [2, 3], ambient: 0.66, floor: '#221a20', kind: 'mine' },
  { name: 'Abismo de Vapor', depth: 110, rock: ROCK.Granite, mix: 0.0,  ores: [3, 4], ambient: 0.78, floor: '#1a1620', kind: 'mine' },
];

// superfície
export const DEPOT = { x: 8, y: 21, w: 4, h: 2 };
export const MARKET = { x: 14, y: 21, w: 4, h: 2 };
export const WORKSHOP = { x: 20, y: 21, w: 4, h: 2 };
export const SPAWN = { x: 13, y: 25 };
export const MOUNTAIN = { x: 22, y: 2, w: 15, h: 16 };
export const GATE = { x: 26, y: 17 };

export function levelName(i: number) {
  return levelDefFor(i).name;
}
export function levelDepth(i: number) {
  return levelDefFor(i).depth;
}

const DEEP_NAMES = ['Veios Fundos', 'Poço Cego', 'Câmara de Ferro', 'Salão de Vapor', 'Coração de Latão'];

/** Andares 0–4 são desenhados à mão; do 5 em diante escalam. */
export function levelDefFor(i: number): LevelDef {
  if (i >= 0 && i < LEVELS.length) return LEVELS[i];
  const k = Math.max(0, i - LEVELS.length);
  const round = Math.floor(k / DEEP_NAMES.length) + 1;
  const name = `${DEEP_NAMES[k % DEEP_NAMES.length]}${round > 1 ? ' ' + round : ''}`;
  return {
    name,
    depth: 110 + (k + 1) * 40,
    rock: ROCK.Granite,
    mix: Math.min(0.45, 0.1 + k * 0.05),
    ores: [3, 4],
    ambient: 0.8,
    floor: '#171320',
    kind: 'mine',
  };
}

/* ---------------------------------------------------------------- economia */

export interface Pickaxe { name: string; power: number; cost: number }
export const PICKAXES: Pickaxe[] = [
  { name: 'Picareta de ferro',   power: 1, cost: 0 },
  { name: 'Picareta de aço',     power: 2, cost: 260 },
  { name: 'Perfuratriz a vapor', power: 3, cost: 1100 },
];

export interface Pack { name: string; cap: number; cost: number }
export const PACKS: Pack[] = [
  { name: 'Mochila de lona',      cap: 30, cost: 0 },
  { name: 'Mochila reforçada',    cap: 45, cost: 220 },
  { name: 'Cargueiro de latão',   cap: 60, cost: 850 },
];

/** Quanto mais raso o mercado, mais vender de uma vez derruba o preço. */
export const MARKET_DEPTH = [240, 150, 90, 40, 14];
