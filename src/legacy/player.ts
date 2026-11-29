import { ROCK, ROCK_AIR, ROCKS, STEP_TIME } from './config';
import type { Level } from './level';
import { isAdjacent, type Cell } from './path';

export type PEvent =
  | { type: 'break'; x: number; y: number; rock: number; ore: number }
  | { type: 'digstart'; x: number; y: number }
  | { type: 'blocked' }
  | { type: 'step' }
  | { type: 'arrived' }
  | { type: 'door' };

export class Player {
  level = 0;
  gx: number;
  gy: number;
  rx: number;
  ry: number;
  moving = false;
  dig: { x: number; y: number } | null = null;
  digT = 0;
  digDur = 1;
  facing = 1;
  animT = 0;
  pickPower = 1;
  path: Cell[] = [];
  /** evita reentrar na porta em que o jogador acabou de chegar */
  private doorArmed = true;
  private lastAxis: 'x' | 'y' = 'x';

  private mFromX = 0;
  private mFromY = 0;
  private mToX = 0;
  private mToY = 0;
  private mT = 0;
  private mDur = STEP_TIME;

  constructor(gx: number, gy: number) {
    this.gx = gx; this.gy = gy;
    this.rx = gx; this.ry = gy;
  }

  get digProgress() { return this.dig ? Math.min(1, this.digT / this.digDur) : 0; }
  get busy() { return this.moving || this.dig !== null; }

  clearMove() {
    this.moving = false;
    this.mT = 0;
    this.dig = null;
    this.path = [];
    this.rx = this.gx;
    this.ry = this.gy;
  }

  /** chegou por uma porta: não dispara a mesma porta de novo */
  suppressDoor() {
    this.doorArmed = false;
  }

  setPath(cells: Cell[]) {
    this.path = cells;
    this.dig = null;
  }

  /**
   * Segurar o mouse: anda na direção do alvo, uma célula por vez.
   * Se a célula da frente é rocha, cava. É o mesmo verbo para andar e minerar.
   */
  steer(tx: number, ty: number, lv: Level, events: PEvent[]) {
    if (this.busy) return;

    const dx = tx - this.gx;
    const dy = ty - this.gy;
    if (dx === 0 && dy === 0) {
      this.path = [];
      return;
    }

    // escolhe o eixo dominante; empata mantendo o último (evita zigue-zague)
    let ax = 0;
    let ay = 0;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    if (adx > ady) ax = Math.sign(dx);
    else if (ady > adx) ay = Math.sign(dy);
    else if (this.lastAxis === 'x') ax = Math.sign(dx);
    else ay = Math.sign(dy);
    this.lastAxis = ax !== 0 ? 'x' : 'y';

    this.path = [];
    this.tryStep(ax, ay, lv, events);
  }

  update(dt: number, lv: Level): PEvent[] {
    const events: PEvent[] = [];
    this.animT += dt;

    if (this.moving) {
      this.mT += dt / this.mDur;
      if (this.mT >= 1) {
        this.gx = this.mToX;
        this.gy = this.mToY;
        this.rx = this.gx;
        this.ry = this.gy;
        this.moving = false;
        events.push({ type: 'step' });

        if (lv.isDoor(this.gx, this.gy)) {
          if (this.doorArmed) {
            this.doorArmed = false;
            this.path = [];
            events.push({ type: 'door' });
            return events;
          }
        } else {
          this.doorArmed = true;
        }

        this.pump(lv, events);
      } else {
        this.rx = this.mFromX + (this.mToX - this.mFromX) * this.mT;
        this.ry = this.mFromY + (this.mToY - this.mFromY) * this.mT;
      }
      return events;
    }

    if (this.dig) {
      this.digT += dt;
      if (this.digT >= this.digDur) {
        const { x, y } = this.dig;
        const rock = lv.rockAt(x, y);
        const ore = lv.oreAt(x, y);
        lv.breakTile(x, y);
        events.push({ type: 'break', x, y, rock, ore });
        this.dig = null;
        this.startMove(x, y);
      }
      return events;
    }

    this.pump(lv, events);
    return events;
  }

  private tryStep(ax: number, ay: number, lv: Level, events: PEvent[]) {
    if (ax === 0 && ay === 0) return;
    const tx = this.gx + ax;
    const ty = this.gy + ay;

    if (lv.isFloor(tx, ty)) {
      this.face(ax, ay);
      this.startMove(tx, ty);
      return;
    }

    if (!lv.inBounds(tx, ty)) {
      events.push({ type: 'blocked' });
      return;
    }

    const rock = lv.rockAt(tx, ty);
    if (rock === ROCK_AIR || rock === ROCK.Bedrock) {
      events.push({ type: 'blocked' });
      return;
    }

    this.face(ax, ay);
    this.dig = { x: tx, y: ty };
    this.digT = 0;
    this.digDur = ROCKS[rock].hardness / this.pickPower;
    events.push({ type: 'digstart', x: tx, y: ty });
  }

  private pump(lv: Level, events: PEvent[]) {
    if (this.moving || this.dig || !this.path.length) return;
    const next = this.path[0];
    if (!isAdjacent(this.gx, this.gy, next.x, next.y) || !lv.isFloor(next.x, next.y)) {
      this.path = [];
      return;
    }
    this.path.shift();
    this.face(next.x - this.gx, next.y - this.gy);
    this.startMove(next.x, next.y);
    if (!this.path.length) events.push({ type: 'arrived' });
  }

  private face(dx: number, dy: number) {
    const sx = dx - dy;
    if (sx > 0) this.facing = 1;
    else if (sx < 0) this.facing = -1;
  }

  private startMove(tx: number, ty: number) {
    this.mFromX = this.rx;
    this.mFromY = this.ry;
    this.mToX = tx;
    this.mToY = ty;
    this.mDur = STEP_TIME;
    this.mT = 0;
    this.moving = true;
  }
}
