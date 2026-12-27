import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser = await chromium.launch({
  channel:'chrome', args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],
});
try {
  const page = await browser.newPage({reducedMotion:'reduce'});
  const base = process.argv[2] || 'http://127.0.0.1:5217/';
  await page.route('**/media/pecvd-chamber-doe.glb*', route=>route.abort());
  await page.route('**/data/recipe-trials.bin*', route=>route.abort());
  await page.goto(base+'#deposition');
  await page.locator('#station-play').click();
  await page.locator('#tour-retry').filter({hasText:'Retry trial data'}).waitFor();
  await page.locator('#tour-toggle').click();
  const canvas = page.locator('#tour-dialog canvas');
  await canvas.evaluate(el=>el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await page.locator('#tour-part').filter({hasText:'Reload for live graphics'}).waitFor({timeout:3000});
  await page.unroute('**/data/recipe-trials.bin*');
  await page.locator('#tour-retry').click();
  await page.locator('#tour-result strong').filter({hasText:'18,732'}).waitFor();
  assert.equal(await page.locator('#tour-retry').isVisible(),false);
  assert.equal(await page.locator('#tour-dialog').getAttribute('data-state'),'paused');
  assert.match(await page.locator('#tour-part').textContent(),/Reload for live graphics/);
  console.log('A paused still updates on graphics loss, and missing trials can still be retried');
} finally {
  await browser.close();
}
