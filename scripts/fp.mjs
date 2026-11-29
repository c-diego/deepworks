import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = 'shots/fp';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text()); });

await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#play');
await sleep(1000);
await page.screenshot({ path: `${OUT}/01-abertura.png` });

await page.click('#play');
await sleep(1200);
await page.screenshot({ path: `${OUT}/02-superficie.png` });

// procura um bloco de minério com espaço livre ao lado
const spot = await page.evaluate(() => {
  const w = window.__dw.world;
  const VX = 48, VY = 28, VZ = 48;
  const at = (x, y, z) => w.get(x, y, z);
  for (let y = 1; y <= 10; y++) {
    for (let z = 2; z < VZ - 2; z++) {
      for (let x = 2; x < VX - 2; x++) {
        const t = at(x, y, z);
        if (t < 4 || t > 8) continue;
        // livre ao sul (z+1)
        if (at(x, y, z + 1) === -1 && at(x, y + 1, z + 1) === -1 && at(x - 1, y, z + 1) === -1 && at(x + 1, y, z + 1) === -1) {
          return { block: [x, y, z], ore: t - 4 };
        }
      }
    }
  }
  return null;
});
console.log('minério', JSON.stringify(spot));

if (spot) {
  const [bx, by, bz] = spot.block;
  await page.evaluate(([x, y, z]) => {
    window.__dw.tp(x + 0.5, y + 0.05, z + 2.2);
    window.__dw.setYaw(0);
    // mira no centro do bloco
    const camY = y + 1.65;
    const dy = (y + 0.5) - camY;
    const dz = 2.2 - 0.5;
    window.__dw.setPitch(Math.atan2(dy, dz));
  }, [bx, by, bz]);
  await sleep(900);
  console.log('na mira', JSON.stringify(await page.evaluate(() => window.__dw.probe())));
  await page.screenshot({ path: `${OUT}/04-mina.png` });

  const before = await page.evaluate(() => window.__dw.state());
  await page.evaluate(() => window.__dw.mine());
  await sleep(2500);
  await page.evaluate(() => window.__dw.unmine());
  await sleep(300);
  const after = await page.evaluate(() => window.__dw.state());
  console.log('antes', JSON.stringify(before), 'depois', JSON.stringify(after));
  await page.screenshot({ path: `${OUT}/05-minerou.png` });
}

console.log('erros', JSON.stringify(errors.slice(0, 5)));
await browser.close();
