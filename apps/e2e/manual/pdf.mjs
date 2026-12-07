// Prints Doc/manual/Just_Baked_User_Guide.html to an A4 PDF next to it, with installed Chrome.
// Run with `pnpm --filter @jb/e2e manual:pdf` after `manual` has taken the screenshots.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const dir = path.resolve(import.meta.dirname, '../../../Doc/manual');
const html = path.join(dir, 'Just_Baked_User_Guide.html');

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.goto(pathToFileURL(html).href, { waitUntil: 'networkidle' });
await page.pdf({
  path: path.join(dir, 'Just_Baked_User_Guide.pdf'),
  format: 'A4',
  printBackground: true,
  margin: { top: '14mm', bottom: '16mm', left: '14mm', right: '14mm' },
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate:
    '<div style="width:100%;font:8px system-ui,sans-serif;color:#8a7f80;padding:0 14mm;display:flex;justify-content:space-between"><span>Just Baked · User guide</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
});
await browser.close();
console.info('Wrote Just_Baked_User_Guide.pdf');
