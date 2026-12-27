// Start the built site first, or pass the portable file URL as the first argument.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const url = process.argv[2] || 'http://127.0.0.1:5175/';
const runs = {
  etch: ['baseline', 'drift', 'warning', 'hold', 'pooled', 'later'],
  deposition: ['recipe', 'golden', 'mix', 'restore'],
  bridge: ['generac', 'usc', 'vindeep', 'larsen', 'banco'],
};
const browser = await chromium.launch({channel:'chrome', headless:true,
  args:['--enable-unsafe-swiftshader', '--use-angle=swiftshader']});
const errors = [];

async function openPage(mobile) {
  const page = await browser.newPage(mobile
    ? {viewport:{width:390,height:844}, reducedMotion:'reduce', isMobile:true, hasTouch:true}
    : {viewport:{width:1440,height:900}, reducedMotion:'no-preference'});
  page.setDefaultTimeout(50000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url().slice(0,160));
  });
  await page.goto(url);
  await page.locator('#scene canvas[data-loaded=etch]').waitFor();
  return page;
}

async function checkOutput(page, station, cue) {
  const panel = page.locator('#station-panel');
  const canvas = page.locator('#tour-dialog #stage canvas[data-loaded="' + station + '"]');
  await canvas.waitFor();
  if (station === 'bridge') {
    assert.equal(await canvas.getAttribute('data-role'), cue);
    assert.equal(await page.locator('button[data-role="' + cue + '"]').getAttribute('aria-pressed'), 'true');
    assert.ok((await panel.locator('[data-role-detail]').textContent()).trim().length > 50);
  } else if (station === 'deposition') {
    const [label, count] = cue === 'recipe' ? ['Baseline', '18,732']
      : cue === 'mix' ? ['Gas mix test', '15,873'] : ['Golden recipe', '19,929'];
    assert.equal(await panel.locator('[data-recipe-label]').textContent(), label);
    assert.equal(await panel.locator('[data-passing]').textContent(), '4 / 4 in range');
    await panel.locator('.trial-total').filter({hasText:count + ' of 20,000'}).waitFor({state:'attached'});
  } else if (cue === 'pooled' || cue === 'later') {
    assert.equal(await panel.locator('[data-sample][aria-pressed=true]').getAttribute('data-sample'), cue);
    assert.equal(await panel.locator('[data-score][aria-pressed=true]').getAttribute('data-score'), '0.45');
    const [caught, flagged] = cue === 'pooled' ? ['29 of 104', '124 of 1,463'] : ['0 of 26', '2 of 463'];
    assert.ok((await panel.locator('.result-bar.good span').textContent()).startsWith(caught));
    assert.ok((await panel.locator('.result-bar.warn span').textContent()).startsWith(flagged));
  } else if (cue === 'drift') {
    await page.waitForFunction(() => document.querySelector('[data-step]')?.value === '3');
  } else {
    assert.equal(await panel.locator('[data-step]').inputValue(), {baseline:'0', warning:'7', hold:'8'}[cue]);
    if (cue === 'warning') {
      assert.match(await panel.locator('[data-decision]').textContent(), /First warning/);
      const gas = await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'still' : 'moving';
      await page.locator('#tour-dialog canvas[data-gas='+gas+']').waitFor();
    }
    if (cue === 'hold') {
      assert.match(await panel.locator('[data-decision]').textContent(), /8 exposed, 192 protected/);
      assert.equal(await panel.locator('[data-avoided]').textContent(), '$441,600');
      await page.locator('#tour-dialog canvas[data-gas=off]').waitFor();
    }
  }
}

async function run(page, stationOnly) {
  const dialog = page.locator('#tour-dialog');
  const toggle = dialog.locator('#tour-toggle');
  const expected = stationOnly ? runs[stationOnly] : Object.values(runs).flat();
  const stage = await page.locator('#stage').elementHandle();
  // Record every transition, including unexpected extra cues between assertions.
  await dialog.evaluate(el => {
    window.cueLog = [];
    window.cueObserver = new MutationObserver(() => {
      if (el.dataset.cue && el.dataset.cue !== window.cueLog.at(-1)) window.cueLog.push(el.dataset.cue);
    });
    window.cueObserver.observe(el, {attributes:true, attributeFilter:['data-cue']});
  });
  await page.locator(stationOnly ? '#station-play' : '#tour-open').click();
  await page.locator('#tour-dialog:modal').waitFor();
  await dialog.locator('#tour-speed').selectOption('2');
  let previous = '';
  for (const cue of expected) {
    const station = Object.keys(runs).find(key => runs[key].includes(cue));
    await page.locator('#tour-dialog[data-cue="' + cue + '"]').waitFor();
    await checkOutput(page, station, cue);
    if (cue === 'drift' && !stationOnly) await toggle.evaluate(b=>b.click());
    const result = dialog.locator('#tour-result');
    await result.waitFor();
    const message = (await result.innerText()).trim();
    assert.ok(message && message !== previous, 'Missing or stale result for ' + cue);
    previous = message;
    if (cue === 'drift' && !stationOnly) {
      assert.match(await toggle.innerText(), /resume/i);
      const position = await page.locator('[data-step]').inputValue();
      const clock = await dialog.locator('#tour-clock').textContent();
      assert.ok(['3','6'].includes(position), 'Paused drift at wafer ' + position);
      // Longer than the longest cue at double speed. Neither the clock nor the wafer may advance.
      await page.waitForTimeout(7000);
      assert.equal(await dialog.getAttribute('data-cue'), 'drift');
      assert.equal(await page.locator('[data-step]').inputValue(), position);
      assert.equal(await dialog.locator('#tour-clock').textContent(), clock);
      await toggle.click();
      assert.match(await toggle.innerText(), /pause/i);
    }
    console.log(stationOnly || 'tour', cue, message);
  }
  await page.locator('#tour-dialog[data-state=complete]').waitFor();
  assert.equal(await dialog.getAttribute('data-cue'), expected.at(-1));
  assert.deepEqual(await page.evaluate(() => {
    window.cueObserver.disconnect();
    return window.cueLog;
  }), expected);
  assert.match(await toggle.innerText(), /replay/i);
  if (!stationOnly) {
    await toggle.click();
    await page.locator('#tour-dialog[data-cue=baseline]').waitFor();
    await checkOutput(page, 'etch', 'baseline');
    await page.locator('#tour-dialog[data-cue=drift]').waitFor();
    await checkOutput(page, 'etch', 'drift');
  }
  await dialog.locator('.dialog-close').click();
  await dialog.waitFor({state:'hidden'});
  await page.locator('#viewer-card #stage').waitFor();
  assert.ok(await stage.evaluate(el => el.isConnected && !el.closest('dialog') && el === document.querySelector('#stage')));
  await page.locator('#stage canvas').waitFor();
  if (!stationOnly) {
    const snapshot = () => page.evaluate(() => [location.href, document.querySelector('[data-step]')?.value]);
    const closed = await snapshot();
    await page.waitForTimeout(7000);
    assert.deepEqual(await snapshot(), closed, 'The replay continued after closing');
  }
  assert.deepEqual(errors, []);
}

try {
  console.log('Chrome', browser.version());
  const desktop = await openPage(false);
  await run(desktop);
  await desktop.close();
  const mobile = await openPage(true);
  for (const station of Object.keys(runs)) {
    if (station !== 'etch') await mobile.locator('#stations [data-station="' + station + '"]').click();
    await mobile.locator('#scene canvas[data-loaded="' + station + '"]').waitFor();
    await run(mobile, station);
  }
  console.log('Full tour and three unattended station runs passed');
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
