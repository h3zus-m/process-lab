import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {GLTFLoader} from '../vendor/GLTFLoader.js';
import {roleGroups, stations} from '../assembly-controls.js';
import {sequencePose} from '../scene-3d.js';

const stages = {etch:5, deposition:4, generac:2, banco:2, larsen:2, vindeep:2, usc:3};

for (const [station, {asset}] of Object.entries(stations)) {
  test(station + ' teardown covers every movable part and reverses exactly', async () => {
    const bytes = await readFile(new URL('../media/' + asset + '.glb',import.meta.url));
    const buffer = bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
    const {scene} = await new GLTFLoader().parseAsync(buffer,'');
    for (const id of station === 'bridge' ? Object.keys(roleGroups) : [station]) {
      const root = station === 'bridge' ? scene.getObjectByName(roleGroups[id]) : scene;
      const parts = [];
      root.traverse(node => {
        if (node.userData.explode) parts.push(node.name);
      });
      const start = sequencePose(id,0);
      assert.equal(start.label,'rest');
      assert.deepEqual([...start.travel.keys()].sort(),parts.sort());
      assert.ok([...start.travel.values()].every(value => value === 0));
      const visited = new Set(), labels = new Set(), samples = [];
      for (let i=0; i<stages[id]; i++) {
        const progress = (i+.5)/stages[id];
        const pose = sequencePose(id,progress);
        samples.push([progress,pose]);
        const moving = [...pose.travel].filter(([,amount])=>amount>0 && amount<1);
        assert.ok(moving.length, id+' has an empty stage');
        labels.add(pose.label);
        for (const [name,amount] of pose.travel) {
          if (visited.has(name)) assert.equal(amount,1);
          else if (amount > 0) {
            assert.ok(Math.abs(amount-.5)<1e-10);
            visited.add(name);
          }
        }
      }
      assert.equal(labels.size,stages[id]);
      assert.equal(visited.size,parts.length);
      const end = sequencePose(id,1);
      assert.equal(end.label,'apart');
      assert.ok([...end.travel.values()].every(value => value === 1));
      for (const [progress,pose] of samples.reverse()) assert.deepEqual(sequencePose(id,progress),pose);
      assert.deepEqual(sequencePose(id,0),start);
    }
  });
}
