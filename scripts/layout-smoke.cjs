// Exercise production bundles without connecting to Supabase or sending notifications.
const { chromium } = require('playwright-core');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const root = path.resolve('dist/suraksha-report');

async function smoke() {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://localhost') return route.abort();
      const file = path.resolve(root, '.' + url.pathname);
      if (file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        return route.fulfill({ path: file });
      }
      return route.fulfill({ path: path.join(root, 'index.html') });
    });
    for (const [route, selector] of [['/', 'app-login'], ['/library', 'app-library-public']]) {
      for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('http://localhost' + route);
        await page.locator(selector).waitFor({ timeout: 10000 });
        const iconsLoaded = await page.evaluate(async () =>
          (await document.fonts.load('24px "Material Icons"')).length > 0);
        assert.ok(iconsLoaded, 'Material Icons must load offline');
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (overflow > 1) errors.push(selector + ' at ' + width + ' overflows by ' + overflow);
        await page.screenshot({ path: 'dist/screenshots/' + selector + '-' + width + '.png', fullPage: true });
      }
    }
    assert.deepEqual(errors, []);
    console.log('Eight public layout checks passed');
  } finally {
    await browser.close();
  }
}
smoke().catch(error => { console.error(error); process.exitCode = 1; });
