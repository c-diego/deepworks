import { TILE_W, TILE_H } from './config';

export const HW = TILE_W / 2;
export const HH = TILE_H / 2;

/** Grade isométrica → pixels de mundo. */
export function isoX(x: number, y: number) { return (x - y) * HW; }
export function isoY(x: number, y: number) { return (x + y) * HH; }
