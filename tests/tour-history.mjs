import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';

const url = pathToFileURL(process.argv[2] || '.runtime/portable/index.html');
url.searchParams.set('case','usc');
url.hash = 'bridge';
const browser = await chromium.launch({channel:'chrome', args:['--disable-webgl']});
try {
  const page = await browser.newPage({offline:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const selectedCase = role => page.locator('#bridge-role-picker [data-role="'+role+'"][aria-pressed="true"]');
  const player = page.locator('#tour-dialog');
  await page.goto(url.href);
  await selectedCase('usc').waitFor();
  await page.locator('#stations [data-station="deposition"]').click();
  await page.locator('#tour-open').click();
  for (let i=0;i<10;i++) await page.locator('#tour-next').click();
  assert.equal(await player.getAttribute('data-cue'),'generac');
  assert.equal(new URL(page.url()).hash,'#bridge');
  await page.goBack();
  assert.equal(new URL(page.url()).searchParams.get('case'),'usc');
  await player.waitFor({state:'hidden'});
  await selectedCase('usc').waitFor();
  await page.goForward();
  await selectedCase('generac').waitFor();
  await page.evaluate(() => { location.hash = '#etch'; });
  await page.locator('#workspace[data-station="etch"]').waitFor();
  console.log('Back, Forward, and direct hash navigation match the offline station view');
} finally {
  await browser.close();
}
