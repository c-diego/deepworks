import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = 'shots/dim';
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

await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#play');
await page.click('#play');
await sleep(1200);
await page.screenshot({ path: `${OUT}/01-superficie.png` });

const st = () => page.evaluate(() => window.__dw.state());
const portals = () => page.evaluate(() => window.__dw.portals());
console.log('inicio', JSON.stringify(await st()), 'portais', JSON.stringify(await portals()));

// ir até o portal da montanha
const surfacePortal = (await portals()).find((p) => p.kind === 'down');
await page.evaluate(([x, y, z]) => { window.__dw.tp(x, y, z + 3); window.__dw.setYaw(0); }, [surfacePortal.x + 0.5, surfacePortal.y, surfacePortal.z + 0.5]);
await sleep(700);
await page.screenshot({ path: `${OUT}/02-portal-montanha.png` });

await page.evaluate(([x, y, z]) => window.__dw.tp(x, y, z), [surfacePortal.x + 0.5, surfacePortal.y + 0.2, surfacePortal.z + 0.5]);
await sleep(1200);
console.log('entrou', JSON.stringify(await st()));
await page.screenshot({ path: `${OUT}/03-mina-nivel1.png` });

// minerar
const hit = await page.evaluate(() => window.__dw.probe());
console.log('na mira', JSON.stringify(hit));
await page.evaluate(() => window.__dw.mine());
await sleep(5000);
await page.evaluate(() => window.__dw.unmine());
await sleep(300);
console.log('minerou', JSON.stringify(await st()));
await page.screenshot({ path: `${OUT}/04-minerando.png` });

// segurar Q para abrir o portal de volta
await page.keyboard.down('KeyQ');
await sleep(7000);
await page.keyboard.up('KeyQ');
const ps = await portals();
console.log('portais depois do Q', JSON.stringify(ps));
await page.screenshot({ path: `${OUT}/05-portal-volta.png` });

// andar até o portal de volta
const back = ps.find((p) => p.kind === 'return');
if (back) {
  await page.evaluate(([x, y, z]) => window.__dw.tp(x + 0.5, y + 0.2, z + 0.5), [back.x, back.y, back.z]);
  await sleep(1400);
}
console.log('voltou', JSON.stringify(await st()));
await page.screenshot({ path: `${OUT}/06-superficie-volta.png` });

console.log('erros', JSON.stringify(errors.slice(0, 5)));
await browser.close();
