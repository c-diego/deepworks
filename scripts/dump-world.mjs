// Extrai o mundo gerado pelo jogo para preview/world.js
import puppeteer from 'puppeteer-core';
import { writeFileSync, mkdirSync } from 'node:fs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
mkdirSync('preview', { recursive: true });

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', `--user-data-dir=${process.env.TEMP}\\dw-dump-${Date.now()}`],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#play');

const data = await page.evaluate(() => {
  const w = window.__dw.world;
  return { w: w.w, h: w.h, rock: Array.from(w.rock), ore: Array.from(w.ore) };
});

writeFileSync('preview/world.js', 'window.WORLD = ' + JSON.stringify(data) + ';\n');
console.log('ok', data.w + 'x' + data.h);
await browser.close();
