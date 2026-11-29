// Teste do ciclo econômico: minerar → guincho → vender → comprar picareta.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = 'shots/econ';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', `--user-data-dir=${process.env.TEMP}\\dw-eco-${Date.now()}`],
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
    return {
      x: d.player.gx, y: d.player.gy, level: d.player.level,
      pack: d.pack.reduce((a, b) => a + b, 0),
      depot: d.depot.reduce((a, b) => a + b, 0),
      money: document.getElementById('money')?.textContent,
      power: d.player.pickPower,
    };
  });

async function screenOf(x, y, h = 0) {
  return page.evaluate(([a, b, c]) => window.__dw.screenOf(a, b, c), [x, y, h]);
}

async function travelTo(tx, ty, maxMs = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const st = await state();
    if (st.x === tx && st.y === ty) return;
    const dx = Math.sign(tx - st.x), dy = Math.sign(ty - st.y);
    if (!dx && !dy) return;
    const p = await screenOf(st.x + dx * Math.min(3, Math.abs(tx - st.x)), st.y + dy * Math.min(3, Math.abs(ty - st.y)));
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await sleep(230);
    await page.mouse.up();
    await sleep(40);
  }
}

// entrar na mina
await page.evaluate(() => window.__dw.walkTo(26, 17));
await sleep(4000);
console.log('nível?', JSON.stringify(await state()));

// minerar veios próximos algumas vezes
for (let i = 0; i < 6; i++) {
  const ore = await page.evaluate(() => {
    const d = window.__dw;
    const L = d.world.at(d.player.level);
    let best = null, bd = 1e9;
    for (let y = 1; y < L.h - 1; y++) for (let x = 1; x < L.w - 1; x++) {
      if (L.ore[y * L.w + x] < 0) continue;
      const dd = Math.abs(x - d.player.gx) + Math.abs(y - d.player.gy);
      if (dd < bd) { bd = dd; best = { x, y }; }
    }
    return best;
  });
  if (!ore) break;
  const p = await screenOf(ore.x, ore.y, 34);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await sleep(2600);
  await page.mouse.up();
  await sleep(150);
}
console.log('após minerar', JSON.stringify(await state()));
await page.screenshot({ path: `${OUT}/01-minerou.png` });

// ir ao guincho (fica ao lado da escada de subida)
const hoist = await page.evaluate(() => {
  const L = window.__dw.world.at(window.__dw.player.level);
  for (let i = 0; i < L.hoist.length; i++) if (L.hoist[i] === 1) return { x: i % L.w, y: Math.floor(i / L.w) };
  return null;
});
console.log('guincho', JSON.stringify(hoist));

if (hoist) {
  await page.evaluate(([x, y]) => window.__dw.walkTo(x, y), [hoist.x, hoist.y]);
  await sleep(5000);
}
console.log('após guincho', JSON.stringify(await state()));
await page.screenshot({ path: `${OUT}/02-guincho.png` });

// mercado
await page.click('#btn-market');
await sleep(400);
await page.screenshot({ path: `${OUT}/03-mercado.png` });
const before = await page.evaluate(() => Array.from(document.querySelectorAll('#panel-body .row')).map((e) => e.innerText.replace(/\n/g, ' | ')));
console.log('linhas', JSON.stringify(before));

// vender tudo do primeiro minério com estoque
const clicked = await page.evaluate(() => {
  const btns = Array.from(document.querySelectorAll('#panel-body button[data-sell]'));
  const b = btns.find((x) => !x.disabled && x.dataset.n === '9999');
  if (!b) return false;
  b.click();
  return true;
});
await sleep(500);
console.log('vendeu?', clicked, JSON.stringify(await state()));
await page.screenshot({ path: `${OUT}/04-vendeu.png` });

// oficina
await page.click('#panel-close');
await page.click('#btn-shop');
await sleep(300);
await page.screenshot({ path: `${OUT}/05-oficina.png` });
const shopRows = await page.evaluate(() => Array.from(document.querySelectorAll('#panel-body .row')).map((e) => e.innerText.replace(/\n/g, ' | ')));
console.log('oficina', JSON.stringify(shopRows));

const bought = await page.evaluate(() => {
  const b = document.querySelector('#panel-body button[data-buy="pick"]');
  if (!b || b.disabled) return false;
  b.click();
  return true;
});
await sleep(400);
console.log('comprou?', bought, JSON.stringify(await state()));
await page.screenshot({ path: `${OUT}/06-comprou.png` });

console.log('erros', JSON.stringify(errors));
await browser.close();
