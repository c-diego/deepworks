import puppeteer from 'puppeteer-core';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', `--user-data-dir=${process.env.TEMP}\\dw-m2-${Date.now()}`],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#play');

const dump = await page.evaluate(() => {
  const w = window.__dw.world;
  const out = [];
  for (const lvl of [0, 1]) {
    const L = w.at(lvl);
    let ores = 0;
    let solid = 0;
    let air = 0;
    const rows = [];
    for (let y = 0; y < L.h; y++) {
      let line = '';
      for (let x = 0; x < L.w; x++) {
        const i = y * L.w + x;
        const r = L.rock[i];
        if (r === -1) { line += L.ore[i] >= 0 ? '*' : '.'; air++; }
        else if (r === 3) { line += 'B'; solid++; }
        else { line += L.ore[i] >= 0 ? 'o' : '#'; solid++; if (L.ore[i] >= 0) ores++; }
      }
      rows.push(line);
    }
    out.push({ level: lvl, air, solid, ores, rows });
  }
  return out;
});

for (const d of dump) {
  console.log(`\n=== andar ${d.level}: piso ${d.air}, rocha ${d.solid}, ore tiles ${d.ores}`);
  console.log(d.rows.join('\n'));
}
await browser.close();
