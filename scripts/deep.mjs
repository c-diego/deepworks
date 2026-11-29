// Teste: prédios, regeneração de minério e andares profundos.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = 'shots/deep';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', `--user-data-dir=${process.env.TEMP}\\dw-deep-${Date.now()}`],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#play');
await page.click('#play');
await sleep(800);
await page.screenshot({ path: `${OUT}/01-predios.png` });

const hud = () =>
  page.evaluate(() => ({
    level: window.__dw.player.level,
    x: window.__dw.player.gx,
    y: window.__dw.player.gy,
    camada: document.getElementById('layer')?.textContent,
    prof: document.getElementById('depth')?.textContent,
    ore: window.__dw.world.at(window.__dw.player.level).oreCount(),
    panel: document.getElementById('panel').classList.contains('show')
      ? document.getElementById('panel-title').textContent
      : null,
  }));

// entrar na praça: andar até o mercado
await page.evaluate(() => window.__dw.walkTo(15, 21));
await sleep(4000);
console.log('no mercado?', JSON.stringify(await hud()));
await page.screenshot({ path: `${OUT}/02-mercado-predio.png` });

await page.evaluate(() => document.getElementById('panel-close').click());
await sleep(300);
await page.evaluate(() => window.__dw.walkTo(21, 21));
await sleep(4000);
console.log('na oficina?', JSON.stringify(await hud()));
await page.screenshot({ path: `${OUT}/03-oficina-predio.png` });
await page.evaluate(() => document.getElementById('panel-close').click());
await sleep(500);

// descer 6 andares
for (let target = 1; target <= 6; target++) {
  const door = await page.evaluate(() => {
    const L = window.__dw.world.at(window.__dw.player.level);
    for (let i = 0; i < L.down.length; i++) if (L.down[i] === 1) return { x: i % L.w, y: Math.floor(i / L.w) };
    return null;
  });
  if (!door) { console.log('sem escada no andar', target - 1); break; }
  await page.evaluate(([x, y]) => window.__dw.walkTo(x, y), [door.x, door.y]);
  const t0 = Date.now();
  let ok = false;
  while (Date.now() - t0 < 35000) {
    const h = await hud();
    if (h.level === target) { ok = true; break; }
    await sleep(200);
  }
  console.log('andar', target, ok ? 'ok' : 'FALHOU', JSON.stringify(await hud()));
}

await page.screenshot({ path: `${OUT}/04-fundo.png` });

// regeneração: contar agora e depois de 10 s
const before = await hud();
await sleep(10000);
const after = await hud();
console.log('regeneração: antes', before.ore, 'depois', after.ore, '(+' + (after.ore - before.ore) + ')');

console.log('erros', JSON.stringify(errors));
await browser.close();
