import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {playlist} from '../tour.js';

const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-webgl']});
const expected=playlist().map(s=>s.cue);
const errors=[];
try {
  const page=await browser.newPage({viewport:{width:390,height:844},offline:true});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url());});
  await page.goto(pathToFileURL(process.argv[2]||'.runtime/portable/index.html').href);
  await page.evaluate(()=>{
    const player=document.getElementById('tour-dialog');
    window.events=[];
    new MutationObserver(()=>{
      if(player.dataset.state!=='playing') return;
      const cue=player.dataset.cue;
      const shown=document.getElementById('tour-result').textContent;
      const still=document.getElementById('still').getAttribute('src');
      window.events.push({cue,shown,still});
    }).observe(player,{attributes:true,attributeFilter:['data-state']});
  });
  await page.locator('#tour-open').click();
  await page.locator('#tour-dialog[data-state=complete]').waitFor({timeout:220000});
  const events=await page.evaluate(()=>window.events);
  assert.deepEqual(events.map(e=>e.cue),expected);
  assert.ok(events.every(e=>e.shown && !e.shown.includes('Unavailable') && e.still));
  assert.equal(await page.locator('#tour-clock').textContent(),'2:00 / 2:00');
  await page.locator('#still').evaluate(n=>n.decode());
  assert.deepEqual(errors,[]);
  console.log('One click, offline, no graphics engine, all 15 steps in order at normal speed. No remote requests.');
}finally{await browser.close();}
