import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {opening,playlist,waferAt} from '../tour.js';
import {knobs,goldenRecipe,readTrials,evaluateTrials,roles,firstWarning,holdWafer} from '../models.js';

test('One program covers each study and exactly 120 active seconds',()=>{
  const full=playlist();
  assert.deepEqual(full,['etch','deposition','bridge'].flatMap(playlist));
  assert.equal(full.reduce((t,s)=>t+s.seconds,0),120);
  assert.deepEqual(playlist('bridge').map(s=>s.cue),roles.map(r=>r.id));
  assert.equal(full.filter(s=>s.teardown).length,7);
  assert.equal(new Set(full.map(s=>s.cue)).size,15);
  assert.deepEqual([0,.4,.5,.95,1].map(opening),[0,1,1,0,0]);
});
test('Pause and seek use the same wafer milestones, including both sides of the warning',()=>{
  assert.equal(waferAt('baseline',1),0);
  const played=Array.from({length:101},(_,i)=>waferAt('drift',i/100));
  assert.deepEqual([...new Set(played)],[1,2,3,4,5,6]);
  assert.equal(waferAt('drift',1),firstWarning-1);
  assert.equal(waferAt('warning',0),firstWarning);
  assert.equal(waferAt('hold',0),holdWafer);
  assert.equal(waferAt('later',0),null);
});
test('Range note identifies precisely the two settings that stray beyond the tested range',()=>{
  const input=readFileSync(new URL('../data/recipe-trials.bin',import.meta.url));
  const samples=readTrials(input.buffer.slice(input.byteOffset,input.byteOffset+input.length));
  for(const recipe of [goldenRecipe,{...goldenRecipe,gas:.19}]){
    const counts=knobs.map(({key,min,max},j)=>{
      const target=2*(recipe[key]-min)/(max-min)-1;
      return samples.filter((v,i)=>i%9===j && Math.abs(v+target)>1).length;
    });
    assert.deepEqual(counts,[1797,0,0,0,4]);
    assert.equal(evaluateTrials(recipe,samples).outside,1801);
  }
});
