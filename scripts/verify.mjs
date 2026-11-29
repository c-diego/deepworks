// Verificação v0.5: segurar o mouse empurra o personagem (andar e cavar no mesmo verbo).
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = 'shots';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', `--user-data-dir=${process.env.TEMP}\\dw-v5-${Date.now()}`],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('404')) errors.push('console: ' + m.text());
});

await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#play');
await page.click('#play');
await sleep(800);
await page.screenshot({ path: `${OUT}/h01-superficie.png` });

const state = () =>
  page.evaluate(() => ({
    x: window.__dw.player.gx,
    y: window.__dw.player.gy,
    level: window.__dw.player.level,
    pack: window.__dw.pack.reduce((a, b) => a + b, 0),
    depth: document.getElementById('depth')?.textContent,
    layer: document.getElementById('layer')?.textContent,
  }));

const log = async (label) => console.log(label, JSON.stringify(await state()));

async function screenOf(x, y, h = 0) {
  return page.evaluate(([a, b, c]) => window.__dw.screenOf(a, b, c), [x, y, h]);
}

async function waitFor(fn, ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await fn()) return true;
    await sleep(120);
  }
  return false;
}

/** segura o mouse sobre a célula até a condição (ou até o tempo acabar) */
async function holdAt(x, y, h, done, maxMs = 20000) {
  const p = await screenOf(x, y, h);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  const ok = await waitFor(done, maxMs);
  await page.mouse.up();
  await sleep(250);
  return ok;
}

await log('inicio');

// 1. segurar na porta da mina: anda até ela e entra sozinho
const p = await screenOf(26, 17);
await page.mouse.move(p.x, p.y);
await page.mouse.down();
const entered = await waitFor(async () => (await state()).level === 1, 20000);
await page.mouse.up();
console.log('entrou?', entered);
await sleep(700);
await log('mina');
await page.screenshot({ path: `${OUT}/h02-mina.png` });

// 2. segurar num bloco: cava um túnel
const dir = await page.evaluate(() => {
  const d = window.__dw;
  const L = d.world.at(d.player.level);
  const p = d.player;
  const opts = [[0, -1], [0, 1], [1, 0], [-1, 0]];
  for (const [dx, dy] of opts) {
    for (let k = 1; k <= 4; k++) {
      if (L.isSolid(p.gx + dx * k, p.gy + dy * k)) return { dx, dy };
    }
  }
  return { dx: 0, dy: -1 };
});
const target = await page.evaluate(([dx, dy]) => ({
  x: window.__dw.player.gx + dx * 5,
  y: window.__dw.player.gy + dy * 5,
}), [dir.dx, dir.dy]);
console.log('direção', JSON.stringify(dir), 'alvo', JSON.stringify(target));

const before = await state();
await holdAt(target.x, target.y, 34, async () => (await state()).pack > 0, 8000);
await log('cavou');
await page.screenshot({ path: `${OUT}/h03-cavando.png` });

// 3. descer pela escada
const door = await page.evaluate(() => {
  const L = window.__dw.world.at(window.__dw.player.level);
  for (let i = 0; i < L.down.length; i++) if (L.down[i] === 1) return { x: i % L.w, y: Math.floor(i / L.w) };
  return null;
});
console.log('escada', JSON.stringify(door));

if (door) {
  await page.evaluate(([x, y]) => {
    const d = window.__dw;
    const L = d.world.at(d.player.level);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (L.isFloor(x + dx, y + dy)) { d.walkTo(x + dx, y + dy); return; }
    }
  }, [door.x, door.y]);

  await waitFor(async () => {
    const st = await state();
    return Math.abs(st.x - door.x) + Math.abs(st.y - door.y) <= 2;
  }, 30000);
  await sleep(400);

  const dp = await screenOf(door.x, door.y);
  await page.mouse.move(dp.x, dp.y);
  await page.mouse.down();
  const ok = await waitFor(async () => (await state()).level === 2, 20000);
  await page.mouse.up();
  console.log('desceu?', ok);
  await sleep(600);
}
await log('andar2');
await page.screenshot({ path: `${OUT}/h04-andar2.png` });

console.log(JSON.stringify({ before, errors }, null, 2));
await browser.close();
