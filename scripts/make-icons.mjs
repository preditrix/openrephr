// Renders images/logo.svg to images/icon{16,32,48,128}.png with Playwright's Chromium
// (transparent corners). Run: node scripts/make-icons.mjs
import {chromium} from '@playwright/test';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = readFileSync(path.join(root, 'images', 'logo.svg'), 'utf8');

const browser = await chromium.launch({ channel: 'chromium' });
for (const size of [16, 32, 48, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  writeFileSync(path.join(root, 'images', `icon${size}.png`), png);
  await page.close();
}
await browser.close();
console.log('icons written');
