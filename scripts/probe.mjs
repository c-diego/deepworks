import puppeteer from 'puppeteer-core';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', `--user-data-dir=${process.env.TEMP}\\dw-dbg-${Date.now()}`],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#play');
await page.click('#play');
await sleep(400);

const read = () =>
  page.evaluate(() => {
    const d = window.__dw;
    return {
      x: d.player.gx, y: d.player.gy, rx: +d.player.rx.toFixed(2), ry: +d.player.ry.toFixed(2),
      dig: d.player.dig ? [d.player.dig.x, d.player.dig.y, d.player.dig.dir] : null,
      moving: d.player.moving,
      pack: d.pack.reduce((a, b) => a + b, 0),
      drops: d.drops.map((o) => [+o.x.toFixed(2), +o.y.toFixed(2), o.ore]),
    };
  });

const target = await page.evaluate(() => {
  const { player, world } = window.__dw;
  const L = world.at(player.level);
  let best = null, bd = 1e9;
  for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
    if (L.ore[y * L.w + x] < 0) continue;
    const d = Math.abs(x - player.gx) + Math.abs(y - player.gy);
    if (d < bd) { bd = d; best = { x, y, ore: L.ore[y * L.w + x] }; }
  }
  return best;
});
console.log('alvo', JSON.stringify(target));

await page.keyboard.down('ArrowDown');
for (let i = 0; i < 14; i++) {
  await sleep(300);
  console.log(i, JSON.stringify(await read()));
}
await page.keyboard.up('ArrowDown');
await browser.close();
