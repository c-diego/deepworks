import puppeteer from 'puppeteer-core';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', `--user-data-dir=${process.env.TEMP}\\dw-crop-${Date.now()}`],
  defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 3 },
});
const page = await browser.newPage();
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#play');
await page.click('#play');
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: 'shots/crop.png', clip: { x: 600, y: 200, width: 340, height: 240 } });
await browser.close();
console.log('ok');
