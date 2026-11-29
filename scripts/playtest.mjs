// Sessão de jogo real (headless) com medições — para avaliar o design, não só a mecânica.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = 'shots/play';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', `--user-data-dir=${process.env.TEMP}\\dw-play-${Date.now()}`],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#play');
await page.click('#play');
await sleep(700);

const state = () =>
  page.evaluate(() => {
    const d = window.__dw;
    const L = d.world.at(d.player.level);
    return {
      x: d.player.gx, y: d.player.gy,
      moving: d.player.moving, digging: !!d.player.dig,
      level: d.player.level,
      pack: d.pack.reduce((a, b) => a + b, 0),
      packDetail: d.pack.map((n, i) => (n ? `${n}x${i}` : '')).filter(Boolean).join(','),
      depot: d.depot.reduce((a, b) => a + b, 0),
      solidAround: [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => L.isSolid(d.player.gx + dx, d.player.gy + dy)).length,
      oreLeft: (() => { let n = 0; for (let i = 0; i < L.ore.length; i++) if (L.ore[i] >= 0) n++; return n; })(),
    };
  });

async function screenOf(x, y, h = 0) {
  return page.evaluate(([a, b, c]) => window.__dw.screenOf(a, b, c), [x, y, h]);
}

/** anda com o mouse em cliques/holds curtos, re-mirando conforme a câmera move */
async function travelTo(tx, ty, maxMs = 25000) {
  const t0 = Date.now();
  let last = await state();
  while (Date.now() - t0 < maxMs) {
    const st = await state();
    if (st.x === tx && st.y === ty) break;
    const dx = Math.sign(tx - st.x);
    const dy = Math.sign(ty - st.y);
    if (dx === 0 && dy === 0) break;
    const px = st.x + dx * Math.min(3, Math.abs(tx - st.x));
    const py = st.y + dy * Math.min(3, Math.abs(ty - st.y));
    const p = await screenOf(px, py);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await sleep(240);
    await page.mouse.up();
    last = st;
  }
  return { ms: Date.now() - t0, from: last };
}

async function shot(name) {
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

const T = {};
console.log('== início', JSON.stringify(await state()));
await shot('01-inicio');

// 1. até a entrada da mina
let r = await travelTo(26, 18);
T.ateEntrada = r.ms;
console.log('até a entrada:', r.ms, 'ms', JSON.stringify(await state()));

// entra (andar sobre a porta)
const p = await screenOf(26, 17);
await page.mouse.move(p.x, p.y);
await page.mouse.down();
await sleep(900);
await page.mouse.up();
await sleep(900);
console.log('== dentro da mina', JSON.stringify(await state()));
await shot('02-mina');

// 2. cavar 8 s segurando no bloco à frente
const before = await state();
const dir = await page.evaluate(() => {
  const d = window.__dw;
  const L = d.world.at(d.player.level);
  for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
    if (L.isSolid(d.player.gx + dx, d.player.gy + dy)) return { dx, dy };
  }
  return { dx: 0, dy: -1 };
});
const tgt = { x: before.x + dir.dx * 6, y: before.y + dir.dy * 6 };
const pp = await screenOf(tgt.x, tgt.y, 34);
const mineT0 = Date.now();
await page.mouse.move(pp.x, pp.y);
await page.mouse.down();
await sleep(8000);
await page.mouse.up();
T.cavou8s = Date.now() - mineT0;
const after = await state();
console.log('depois de 8s cavando:', JSON.stringify(after), '| andou', Math.abs(after.x - before.x) + Math.abs(after.y - before.y), 'tiles');
await shot('03-cavou');

// 3. vasculhar até encher um pouco a mochila (mineração em 3 direções)
for (let i = 0; i < 3; i++) {
  const st = await state();
  const d = await page.evaluate(() => {
    const dd = window.__dw;
    const L = dd.world.at(dd.player.level);
    let best = null;
    for (let y = 1; y < L.h - 1; y++) for (let x = 1; x < L.w - 1; x++) {
      if (L.ore[y * L.w + x] < 0 && L.ore[y * L.w + x] !== -1) continue;
    }
    // veio mais próximo
    let bd = 1e9;
    for (let y = 1; y < L.h - 1; y++) for (let x = 1; x < L.w - 1; x++) {
      if (L.ore[y * L.w + x] < 0) continue;
      const dd2 = Math.abs(x - dd.player.gx) + Math.abs(y - dd.player.gy);
      if (dd2 < bd) { bd = dd2; best = { x, y }; }
    }
    return best;
  });
  if (!d) break;
  const q = await screenOf(d.x, d.y, 34);
  await page.mouse.move(q.x, q.y);
  await page.mouse.down();
  for (let k = 0; k < 12; k++) {
    await sleep(250);
    if ((await state()).pack > st.pack) break;
  }
  await page.mouse.up();
  await sleep(200);
}
console.log('== após vasculhar', JSON.stringify(await state()));
await shot('04-minerando');

// 4. voltar: subir pela porta de cima e ir ao depósito
const up = await page.evaluate(() => {
  const L = window.__dw.world.at(window.__dw.player.level);
  for (let i = 0; i < L.up.length; i++) if (L.up[i] === 1) return { x: i % L.w, y: Math.floor(i / L.w) };
  return null;
});
console.log('porta de subida', JSON.stringify(up));
if (up) {
  const back = await travelTo(up.x, up.y);
  T.ateSaida = back.ms;
  const pp2 = await screenOf(up.x, up.y);
  await page.mouse.move(pp2.x, pp2.y);
  await page.mouse.down();
  await sleep(700);
  await page.mouse.up();
  await sleep(900);
}
console.log('== de volta', JSON.stringify(await state()));
const depotPos = await page.evaluate(() => ({ x: 10, y: 22 }));
r = await travelTo(depotPos.x, depotPos.y);
T.ateDeposito = r.ms;
await sleep(500);
console.log('== no depósito', JSON.stringify(await state()));
await shot('05-deposito');

// 5. descer de novo e medir o custo do retorno
T.totalRetorno = (T.ateSaida || 0) + T.ateDeposito;
console.log('TEMPOS', JSON.stringify(T));
console.log('erros', JSON.stringify(errors));
await browser.close();
