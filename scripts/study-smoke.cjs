// Called by workspace-smoke.cjs with an isolated, authenticated browser fixture.
const assert = require('node:assert/strict');
module.exports = async function study(page, base) {
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
  const go = async (tab) => {
    await page.goto(base + '/student/' + (tab === 'calculator' ? 'utilities/calculator' : tab));
    await page.locator(tab === 'calculator' ? 'main .calc' : 'main .hero').waitFor();
  };
  await page.goto(base + '/student/diary');
  await page.locator('main .hero').waitFor();
  await click('+ New note');
  await page.getByLabel('Title').fill('Practice');
  await page.getByLabel('Details').fill('Mock exam');
  await click('Save');
  await page.locator('article').waitFor();
  await page.reload();
  await page.getByText('Mock exam').waitFor();
  await page.locator('article').getByRole('button', { name: 'Archive', exact: true }).click();
  await page.locator('article').waitFor({ state: 'hidden' });
  await click('Archive');
  await page.locator('article').getByRole('button', { name: 'Trash', exact: true }).click();
  await page.locator('article').waitFor({ state: 'hidden' });
  await click('Trash');
  await click('Restore');
  await click('Notes');
  await page.getByText('Mock exam').waitFor();
  await go('calculator');
  for (const k of ['2', '+', '3', '×', '4', '=']) await click(k);
  assert.ok((await page.locator('output').textContent()).endsWith('14'));
  await page.reload();
  await click('View history');
  await page.getByText('2+3*4 = 14').waitFor();
  for (const tab of ['diary', 'calculator']) {
    await go(tab);
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.screenshot({
        path: 'dist/screenshots/' + tab + '-' + width + '.png',
        fullPage: true,
      });
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        tab + ' ' + width
      );
    }
  }
};
