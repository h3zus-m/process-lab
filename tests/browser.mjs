// Optional local browser checks. Start the normal server before running this file.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const url = process.argv[2] || 'http://127.0.0.1:5175/';
const browser = await chromium.launch({channel:'chrome',headless:true,
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const errors = [];
const page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
page.on('pageerror',error => errors.push(error.message));
page.on('response',response => {
  if (!response.ok() && response.status() !== 304) errors.push(response.status() + ' ' + response.url());
});
const el = query => page.locator(query);
const click = query => el(query).click({timeout:30000});
const action = key => click('[data-action="' + key + '"]');
const text = query => el(query).innerText();
const slider = (query, value) => el(query).evaluate((input, x) => {
  input.value = String(x);
  input.dispatchEvent(new Event('input',{bubbles:true}));
},value);
const loaded = station => el('#scene canvas[data-loaded="' + station + '"]').waitFor({timeout:12000});
const station = async name => {
  await click('#stations [data-station="' + name + '"]');
  await loaded(name);
};
const fits = async name => {
  await page.waitForSelector('#scene .part-pin:visible');
  const layout = await page.evaluate(() => {
    const max = document.documentElement.clientWidth;
    return {width:max, extra:document.documentElement.scrollWidth - max,
      clipped:[...document.querySelectorAll('button,input,select,a')].filter(b=>{
        const r=b.getBoundingClientRect();
        return r.width && r.top>=0 && (r.left< -1 || r.right>max+1);
      }).map(b=>b.outerHTML.slice(0,140))};
  });
  assert.ok(!layout.extra && !layout.clipped.length, name + JSON.stringify(layout));
};
try {
  console.log('Chrome',browser.version());
  await page.goto(url);
  await loaded('etch');
  await action('run-excursion');
  assert.equal(await el('[data-step]').inputValue(),'7');
  assert.match(await text('[data-decision]'), /First warning/);
  await action('run-excursion');
  assert.equal(await el('[data-step]').inputValue(),'8');
  assert.equal(await text('[data-avoided]'),'$441,600');
  await slider('[data-step]',200);
  assert.match(await text('[data-decision]'),/8 exposed, 192 protected/);
  await el('canvas[data-gas=off]').waitFor();
  await action('pm-reset');
  assert.match(await text('[data-pm-readout]'),/29 healthy/);
  await action('reset');
  await el('canvas[data-gas=still]').waitFor();
  await action('benchmark');
  for(const [sample,counts] of [['later',[9,2,1]],['pooled',[192,124,79]]]) {
    await click('[data-sample='+sample+']');
    for (const [i,score] of ['0.40','0.45','0.50'].entries()) {
      await click('[data-score="'+score+'"]');
      assert.ok((await text('.result-bar.warn span')).startsWith(counts[i]+' of '));
    }
  }
  await station('deposition');
  await el('.trial-total').waitFor();
  assert.match(await text('.trials [data-engine]'),/WebAssembly/);
  for (const [key,count] of [['baseline','18,732'],['golden','19,929'],['stress-test','15,873']]) {
    if (key!=='baseline') await action(key);
    assert.ok((await text('.trial-total')).includes(count));
  }
  assert.equal(await text('[data-passing]'),'4 / 4 in range');
  await slider('[data-knob=spacing]',500);
  assert.equal(await text('[data-recipe-label]'),'Custom recipe');
  await action('baseline');
  assert.match(await text('.trial-total'),/18,732/);
  console.log('Alarm, benchmark and live recipe checks passed');
  await page.setViewportSize({width:900,height:820});
  const cases = ['generac','usc','vindeep','larsen','banco'];
  for (const name of process.env.SKIP_FILMS ? [] : ['etch','deposition',...cases]) {
    if (cases.includes(name)) {
      if (name==='generac') await station('bridge');
      await click('button[data-role='+name+']');
      assert.equal(new URL(page.url()).searchParams.get('case'),name);
      await slider('#explode',65);
      for (const button of await el('#scene .part-pin').all()) {
        await button.click();
        const key = await button.getAttribute('data-part');
        assert.equal(await el('[data-subpart="'+key+'"]').getAttribute('aria-pressed'),'true');
        assert.equal(await el('#explode').inputValue(),'65');
      }
      assert.ok((await el('#studio-full').getAttribute('href')).includes(name+'-exploded-8k.jpg'));
    } else await station(name);
    await click('#story-open');
    for (let stage=0; stage<5; stage++) {
      const target = '[data-story-index="'+stage+'"]';
      await click(target);
      assert.equal(await el(target).getAttribute('aria-pressed'),'true');
      assert.ok((await text('#story-transcript')).length>50);
    }
    await click('#story-compare');
    await slider('#story-scrub',100);
    await page.keyboard.press('Escape');
    await el('#story-dialog').waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>document.activeElement.id),'story-open');
    console.log('Film and comparison passed',name);
  }
  for (const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width,height:820});
    for(const name of ['etch','deposition','bridge']) {
      await station(name);
      if (name==='deposition') { await action('stress-test'); await el('.trial-total').waitFor(); }
      if (name==='bridge') await click('button[data-role=banco]');
      await fits(name);
    }
    console.log('Layout passed',width);
  }
  await click('#tour-open');
  await click('#tour-toggle');
  for(const name of [...Array(5).fill('etch'),...Array(4).fill('deposition'),...Array(5).fill('bridge')]) {
    await click('#tour-next');
    await loaded(name);
  }
  assert.equal(await el('button[data-role=banco]').getAttribute('aria-pressed'),'true');
  await click('#tour-reset');
  await click('#tour-dialog .dialog-close');
  await loaded('etch');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await click('#flow-motion');
  await el('canvas[data-gas=moving]').waitFor();
  await click('#flow-motion');
  await action('run-excursion');
  await page.waitForFunction(()=>document.getElementById('drift-position').value==='7');
  await action('run-excursion');
  await el('canvas[data-gas=off]').waitFor();
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.deepEqual(errors,[]);
  console.log('Timed replay and manual tour passed');
  if (/^http/.test(url)) {
    await page.route(/\.(glb|wasm)(\?|$)/,route=>route.abort());
    await page.goto(url+'?case=banco#bridge');
    for (const name of ['bridge','etch','deposition']) {
      if (name!=='bridge') await click('#stations [data-station='+name+']');
      for (const value of [0,100]) {
        await el('#still:not([hidden])').waitFor({timeout:10000});
        await slider('#explode',value);
        await el('#still').evaluate(img=>img.decode());
        assert.ok(await el('#pins').isDisabled());
        assert.equal((await el('#still').getAttribute('src')).includes('exploded'),value===100);
      }
    }
    await action('golden');
    await el('.trial-total').waitFor();
    assert.match(await text('.trials [data-engine]'),/JavaScript/);
    assert.match(await text('.trial-total'),/19,929/);
    await page.route(/recipe-trials\.bin/,route=>route.abort());
    await page.reload();
    await el('[data-action=retry]').waitFor({timeout:5000});
    await action('stress-test');
    await page.unroute(/recipe-trials\.bin/);
    await action('retry');
    await el('.trial-total').waitFor();
    assert.match(await text('.trial-total'),/15,873/);
    console.log('Model, calculation fallback and retry checks passed');
  }
  assert.deepEqual(errors,[]);
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
