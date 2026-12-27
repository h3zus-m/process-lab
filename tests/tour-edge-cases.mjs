import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';

const url = pathToFileURL(process.argv[2] || '.runtime/portable/index.html').href;
const browser = await chromium.launch({
  channel:'chrome', args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],
});
try {
  const page = await browser.newPage({offline:true,reducedMotion:'reduce'});
  const click = id => page.locator('#'+id).click();
  await page.goto(url);
  await click('tour-open');
  const dialog = page.locator('#tour-dialog');
  await dialog.locator('canvas[data-loaded=etch]').waitFor();
  await click('tour-toggle');
  const time = await page.locator('#tour-clock').textContent();
  await dialog.locator('canvas').evaluate(canvas => canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await dialog.locator('#still:visible').waitFor();
  assert.equal(await page.locator('#tour-part').textContent(),'Studio still · Reload for live graphics');
  assert.equal(await page.locator('#tour-retry').isVisible(),false);
  assert.equal(await page.locator('#tour-clock').textContent(),time);
  assert.equal(await dialog.getAttribute('data-state'),'paused');
  await page.keyboard.press('Escape');

  await page.setViewportSize({width:512,height:300});
  await click('tour-open');
  await click('tour-toggle');
  for (let step=0;step<5;step++) await click('tour-next');
  await page.locator('#tour-result strong').first().waitFor();
  const copy = dialog.locator('.show-copy');
  assert.ok(await copy.evaluate(el => el.scrollHeight>el.clientHeight),'Fixture must overflow');
  await copy.press('PageDown');
  assert.ok(await copy.evaluate(el => el.scrollTop>0),'Keyboard reveals more evidence');
  await copy.press('Home');
  assert.equal(await copy.evaluate(el => el.scrollTop),0);
  await copy.press('End');
  assert.ok(await copy.evaluate(el => el.scrollTop+el.clientHeight>=el.scrollHeight-1));
  await copy.press('ArrowLeft');
  assert.equal(await copy.evaluate(el => el.scrollTop),0,'A new step starts at the top');
  await page.keyboard.press('Escape');

  await click('advisor-open');
  const input=page.locator('#advisor-dialog input');
  await input.fill('warning');
  await input.press('Enter');
  await page.getByText('Which detector caught the gas drift first?',{exact:true}).waitFor();
  await page.locator('#advisor-dialog').getByText(/affected wafer 7/).waitFor();
  console.log('Paused graphics loss, zoomed keyboard scrolling and warning search passed offline');
} finally {
  await browser.close();
}
