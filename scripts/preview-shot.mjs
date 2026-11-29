import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files'],
  defaultViewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('file:///' + resolve('preview/index.html').replace(/\\/g, '/'), {
  waitUntil: 'networkidle0',
  timeout: 30000,
});
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: 'shots/preview-projecao.png', fullPage: true });
console.log(JSON.stringify({ errors }));
await browser.close();
