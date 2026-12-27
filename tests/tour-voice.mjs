import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';

const url = pathToFileURL(process.argv[2] || '.runtime/portable/index.html').href;
const browser = await chromium.launch({channel:'chrome', args:['--disable-webgl']});
try {
  const page = await browser.newPage({offline:true, reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install();
  await page.addInitScript(() => {
    window.spoken = [];
    window.cancellations = 0;
    Object.defineProperty(window,'speechSynthesis',{value:{
      cancel() { window.cancellations++; },
      speak(message) { window.spoken.push(message); },
    }});
  });
  await page.goto(url);
  await page.locator('#tour-open').click();
  await page.locator('#tour-result strong').first().waitFor();
  await page.locator('#tour-speed').selectOption('2');
  await page.locator('#voice').check();
  await page.clock.runFor(4000);
  const cue = () => page.locator('#tour-dialog').getAttribute('data-cue');
  assert.equal(await cue(),'baseline','Keep the step visible during speech after its timer finishes');
  assert.equal(await page.evaluate(() => window.cancellations),0);
  await page.evaluate(() => window.spoken.at(-1).onend());
  await page.clock.runFor(100);
  assert.equal(await cue(),'drift');

  await page.clock.runFor(31000);
  assert.equal(await cue(),'warning');
  assert.equal(await page.locator('#voice').isChecked(),false);
  assert.match(await page.locator('#tour-step').textContent(),/Voice unavailable/);
  assert.equal(await page.evaluate(() => window.cancellations),1);

  await page.locator('#voice').check();
  await page.locator('#tour-toggle').click();
  await page.clock.runFor(5000);
  assert.equal(await cue(),'warning','Pausing cancels speech and stops advancement');
  await page.locator('#tour-toggle').click();
  await page.evaluate(() => window.spoken.at(-2).onend());
  await page.clock.runFor(4000);
  assert.equal(await cue(),'warning','A cancelled utterance cannot advance its replacement');
  await page.evaluate(() => window.spoken.at(-1).onend());
  await page.clock.runFor(100);
  assert.equal(await cue(),'hold');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#tour-dialog').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('Voice playback waits for speech, recovers from timeout, and ignores stale events');
} finally {
  await browser.close();
}
