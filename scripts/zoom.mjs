// Zoom alto numa região da tela, para inspecionar arte e artefatos.
import puppeteer from 'puppeteer-core';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', `--user-data-dir=${process.env.TEMP}\\deepworks-profile-${Date.now()}`],
  defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 3 },
});
const page = await browser.newPage();
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#play', { timeout: 30000 });
await page.click('#play');
await sleep(400);

await page.keyboard.down('ArrowDown');
await sleep(1600);
await page.keyboard.up('ArrowDown');
await page.keyboard.down('ArrowRight');
await sleep(1800);
await page.keyboard.up('ArrowRight');
await sleep(300);

await page.screenshot({
  path: 'shots/zoom.png',
  clip: { x: 480, y: 300, width: 320, height: 220 },
});
await browser.close();
console.log('ok');
