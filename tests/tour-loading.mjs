import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser = await chromium.launch({
  channel:'chrome', args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],
});
try {
  const page = await browser.newPage({reducedMotion:'reduce'});
  const url = process.argv[2] || 'http://127.0.0.1:5217/';
  const status = page.locator('.tour-announcement');
  let releaseModel;
  const delay = new Promise(resolve => { releaseModel = resolve; });
  await page.route('**/media/pecvd-chamber-doe.glb*', async route => {
    await delay;
    await route.continue();
  });
  await page.goto(url);
  await page.locator('#tour-open').click();
  await page.locator('#tour-result strong').first().waitFor();
  await page.locator('#tour-toggle').click();
  for (let step=0;step<6;step++) await page.locator('#tour-next').press('Enter');
  try {
    assert.equal(await status.textContent(),'Thin-film deposition. Loading study.');
    assert.equal(await page.locator('#tour-source').textContent(),'Loading study');
    assert.equal(await page.evaluate(() => document.activeElement.id),'tour-next');
  } finally {
    releaseModel();
  }
  await page.locator('#tour-result strong').first().waitFor();
  assert.match(await status.textContent(),/Thin-film deposition.*18,732/);
  console.log('A slow station change announces loading, then the new evidence, while keeping keyboard focus');
} finally {
  await browser.close();
}
