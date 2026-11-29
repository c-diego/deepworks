// Tipos compartilhados entre simulação e render.

export interface Drop {
  x: number;      // em unidades de tile (centro da célula = célula + 0.5)
  y: number;
  ore: number;
  lock: number;   // segundos em que não pode ser recolhido
  magnet: boolean; // minério minerado voa para o jogador; o descartado, não
  dead: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  kind: 'chip' | 'spark';
}

export interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}
