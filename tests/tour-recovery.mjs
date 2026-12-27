// Hosted fixture with controlled failures. No changes to the release files.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {playlist} from '../tour.js';
const base=process.argv[2] || 'http://127.0.0.1:5175/';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-webgl']});
try {
  const page=await browser.newPage({viewport:{width:320,height:568},reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const click=id=>page.locator('#'+id).click();
  const dialog=page.locator('#tour-dialog');
  await page.addInitScript(()=>{
    window.reads=[];
    Object.defineProperty(window,'speechSynthesis',{value:{
      cancel(){},speak(message){ window.reads.push(message.text); if(window.failSpeech) message.onerror(); }
    }});
    Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class {constructor(text){this.text=text;}}});
  });
  await page.route(/artifacts-qa\//,r=>r.abort());
  await page.route(/recipe-trials\.bin/,r=>r.abort());
  await page.goto(base);
  await click('tour-open');
  await page.locator('#tour-result strong').first().waitFor();
  await click('voice');
  await click('tour-toggle');
  await click('tour-toggle');
  assert.equal(await page.evaluate(()=>window.reads.length),2);
  await page.evaluate(()=>{window.failSpeech=true;});
  await click('tour-toggle');
  await click('tour-toggle');
  assert.equal(await page.locator('#voice').isChecked(),false);
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  assert.equal(await dialog.getAttribute('data-state'),'paused');
  await page.locator('#still-note').waitFor();
  const reports=[];
  for(const [i,{cue}] of playlist().entries()) {
    if(i) await page.keyboard.press('ArrowRight');
    await page.locator('#tour-dialog[data-cue="'+cue+'"] #tour-result strong').first().waitFor();
    if(cue==='golden'){
      assert.match(await page.locator('#tour-result').innerText(),/Unavailable/);
      await page.unroute(/recipe-trials\.bin/);
      await click('tour-retry');
      await page.locator('#tour-result').filter({hasText:'19,929'}).waitFor();
      assert.equal(await dialog.getAttribute('data-cue'),'golden');
      assert.equal(await dialog.getAttribute('data-state'),'paused');
      await page.unroute(/artifacts-qa\//);
      await click('tour-retry');
      await page.locator('#still').evaluate(img=>img.decode());
      assert.equal(await dialog.getAttribute('data-cue'),'golden');
    }
    for(const [width,height] of [[320,568],[390,844],[667,375],[844,390],[1366,768]]) {
      await page.setViewportSize({width,height});
      const bad=await dialog.evaluate(d=>{
        const issues=[];
        for(const node of [d,...d.querySelectorAll('.show-copy, .show-controls, #tour-result, #tour-note, #tour-part, #tour-toggle, #tour-next, #tour-speed')]) {
          const r=node.getBoundingClientRect();
          if (node.scrollHeight>node.clientHeight+1||node.scrollWidth>node.clientWidth+1||r.bottom>innerHeight+1||r.right>innerWidth+1||r.left<0||r.top<0)
            issues.push([node.id||node.className,node.scrollHeight-node.clientHeight,node.scrollWidth-node.clientWidth]);
        }
        return issues;
      });
      if(bad.length) reports.push([cue,width,...bad]);
    }
  }
  assert.equal(await page.evaluate(()=>document.activeElement.id),'tour-toggle');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await dialog.getAttribute('data-cue'),'larsen');
  await click('tour-reset');
  assert.equal(await dialog.getAttribute('data-cue'),'baseline');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>document.activeElement.id),'tour-open');
  assert.deepEqual(errors,[]);
  console.log('Recovery, text, simulated speech, keyboard, tab hiding, same-step retry passed');
  console.log('Layout issues',JSON.stringify(reports));
  assert.equal(reports.length,0);
} finally {await browser.close();}
