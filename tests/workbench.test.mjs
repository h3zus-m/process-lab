import {caseStory, projectFigures, stageNames} from '../story-content.js';
import {stations} from '../assembly-controls.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {findEvidence} from '../advisor.js';
import {alarmDelays, baselineRecipe, excursions, fmeaRisks, goldenRecipe, inSpec, predictRecipe, responses, roles} from '../models.js';
import {release, runtimeContents, runtimeFiles} from '../build.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('EXC-003 detector delays match verified fab simulator outputs', () => {
  assert.equal(alarmDelays.sumAlarm, 6);
  assert.equal(alarmDelays.weightedAlarm, 7);
  assert.equal(alarmDelays.singleAlarm, 13);
  assert.deepEqual(excursions.map(e => e.id), ['EXC-001', 'EXC-002', 'EXC-003', 'EXC-004']);
  for (const item of excursions) {
    assert.ok(stations.etch.parts.some(([key]) => key === item.part), `Missing CAD part for ${item.id}`);
  }
  assert.equal(fmeaRisks.length, 4);
  assert.deepEqual(fmeaRisks.map(r => [r.baseRpn, r.optRpn]), [[240, 32], [270, 54], [210, 28], [288, 48]]);
});

test('OLS recipe predictor evaluates Golden Recipe inside all four specs', () => {
  const baseOut = predictRecipe(baselineRecipe);
  const goldOut = predictRecipe(goldenRecipe);

  assert.equal(baseOut.nu.toFixed(2), '2.81');
  assert.ok(Math.abs(goldOut.nu - 1.294) < 0.02);
  assert.ok(Math.abs(goldOut.rate - 485.0) < 0.5);
  assert.ok(Math.abs(goldOut.stress - (-109.3)) < 0.5);
  assert.ok(Math.abs(goldOut.index - 1.4618) < 0.0005);

  for (const spec of responses) {
    assert.equal(inSpec(goldOut[spec.key], spec), true, `Golden recipe failed spec: ${spec.key}`);
  }
});

test('The film and risk controls agree with the published recipe', () => {
  const [uniformity, stress, optics, particles] = fmeaRisks;
  assert.match(uniformity.control, /830 watts.*3\.02 Torr.*361\.3 thousandths/);
  assert.match(stress.control, /-109\.3 megapascals/);
  assert.match(optics.control, /0\.180.*1\.4618/);
  assert.match(particles.control, /3\.58 to 3\.02 Torr/);
  assert.equal(caseStory('deposition').film.result, '99.64% modeled first-pass yield');
});

test('Browser entry points and their imports reference the same release', () => {
  const html = runtimeContents('index.html').toString('utf8');
  assert.ok(html.includes(`./app.js?v=${release}`));
  assert.ok(html.includes(`./panels.css?v=${release}`));
  assert.ok(runtimeContents('app.js').includes(`./station-panels.js?v=${release}`));
  assert.ok(runtimeContents('story.js').includes(`./vendor/mediabunny.min.mjs?v=${release}`));
  assert.ok(runtimeContents('vendor/GLTFLoader.js').includes(`./three.module.min.js?v=${release}`));
});

test('Cross-industry bridge contains all 5 work stories, ownership, 4 stakeholder lenses, CAD metadata, trade-offs and glossary', () => {
  assert.deepEqual(roles.map(role => role.id), ['generac', 'usc', 'vindeep', 'larsen', 'banco']);
  const warehouseRows = roles.find(role => role.id === 'usc').chart.bars;
  const itemShare = warehouseRows.find(row => row.val === '18% of item types');
  const pickShare = warehouseRows.find(row => row.val === '79% of picks');
  assert.equal(itemShare?.pct, 18);
  assert.equal(pickShare?.pct, 79);
  assert.equal(itemShare.basePct, undefined);
  assert.equal(pickShare.basePct, undefined);
  for (const role of roles) {
    for (const field of ['roleTitle', 'period', 'location', 'thesis', 'narration', 'situation', 'problem', 'action', 'tradeoff', 'ownership', 'partnerScope', 'provenance', 'result', 'next', 'equivalent']) {
      assert.ok(role[field] && role[field].length >= 10, `${role.id} missing ${field}`);
    }
    assert.equal(role.subparts.length, 3, `${role.id} should map 3 GLB hardware subsystems`);
    for (const [, , , meta] of role.subparts) {
      assert.ok(meta?.spec && meta?.failure && meta?.gate, `${role.id} subpart missing CAD spec metadata`);
    }
    assert.equal(role.kpis.length, 3, `${role.id} should expose 3 KPI cells`);
    assert.equal(role.steps.length, 3, `${role.id} should expose 3 method steps`);
    assert.equal(role.glossary.length, 3, `${role.id} should define 3 Level-0 terms`);
    for (const pillar of ['r2r', 'fdc', 'iot', 'ops']) {
      assert.ok(role.pillars?.[pillar]?.length > 25, `${role.id} missing stakeholder lens ${pillar}`);
    }
  }
});

test('Every illustrated sequence shows before, action, after and follow-up and published evidence', () => {
  assert.deepEqual(stageNames, ['Situation','Task','Action','Result','Keep it working']);
  for (const [id, figures] of Object.entries(projectFigures)) {
    const story = caseStory(id);
    assert.equal(figures.length,4);
    assert.equal(story.frames.length,5);
    assert.equal(story.checks.length,3);
    assert.ok(story.before && story.after);
    assert.equal(story.film.evidence.length,2);
    assert.ok(story.film.hook && story.film.action && story.film.result && story.film.outcome);
    assert.deepEqual(story.comparison.phases.map(phase => phase.label), ['Before','In progress','After']);
    assert.ok(story.comparison.phases.every(phase => phase.fixedView && phase.text));
    const parts = stations[id].parts.map(([part]) => part);
    for (const stage of story.frames) {
      assert.ok(parts.includes(stage.part));
      assert.ok(stage.text.length > 90 && figures[stage.chart]);
    }
    for (const figure of figures) assert.ok(runtimeFiles.includes(figure.src.slice(2)));
  }
  for (const role of roles) {
    const story = caseStory('bridge',role.id);
    assert.equal(story.frames.length,5);
    assert.equal(story.checks.length,3);
    assert.ok(story.before && story.after);
    assert.equal(story.film.evidence.length,{generac:3,usc:3,vindeep:3,larsen:2,banco:1}[role.id]);
    assert.ok(story.film.evidence.every(([stage, detail]) => story.frames[stage] && detail));
    assert.deepEqual(story.comparison.phases.map(phase => phase.label), ['Before','In progress','After']);
    assert.ok(story.comparison.phases.every(phase => phase.fixedView && phase.text));
    assert.equal(story.controls.length,3);
    assert.ok(story.controls.every(sequence => sequence.length === 3));
    for (const stage of story.frames) {
      assert.ok(role.subparts.some(([part]) => part === stage.part));
      for (const movement of [].concat(stage.movement ?? [])) {
        assert.ok(role.subparts.some(([part]) => part === movement.part));
      }
      assert.ok(stage.text.length > 90);
    }
    assert.ok(story.chart.bars.length);
  }
});

test('Banco comparison moves one tube and its fixture through distinct poses', () => {
  const [before, action, after] = caseStory('bridge','banco').comparison.phases;
  assert.ok([before, action, after].every(phase => phase.frameTarget === 'Banco_Joint_View'));
  assert.equal(action.movement[0].pivot,'Banco_Tube_Pivot');
  assert.equal(action.movement[1].part,'Banco_Alignment_Fixture');
  assert.ok(before.movement[0].tilt[0] > 0);
  assert.ok(before.movement[1].slideY[0] > 0);
  assert.deepEqual(after.movement.map(move => move.tilt ?? move.slideY ?? move.slideX),[[0,0],[0,0],[0,0]]);
  const [align, guide, insert] = action.movement;
  assert.equal(insert.pivot,align.pivot);
  assert.ok(insert.timing[0] > Math.max(align.timing[1],guide.timing[1]),'Tube enters before alignment completes');
  assert.ok(insert.slideX[0] < 0 && align.tilt[1] === 0);
  // The illustrated tube tip must stay clear of the witness ring throughout alignment.
  const tubePivot = -1.05;
  const tipFromPivot = 2.17;
  const witnessMouth = 1.012;
  assert.ok(tubePivot + insert.slideX[0] + tipFromPivot < witnessMouth);
  assert.ok(tubePivot + insert.slideX[1] + tipFromPivot > witnessMouth);
});

test('The optical scan stays on its cross-seam rail and the centered probe remains fixed', () => {
  const [, action] = caseStory('bridge','larsen').comparison.phases;
  assert.equal(action.movement.length,1);
  const [motion] = action.movement;
  assert.equal(motion.pivot,'Optical_Head_Slide');
  // Blender rail endpoints are +/- .50 with a slide center at -.03 and a .17 half-width.
  for (const travel of motion.travel) {
    const center = -.03 - travel;
    assert.ok(center-.17 >= -.50 && center+.17 <= .50,'Optical carriage leaves the rails');
  }
});

test('Every comparison close-up and animation maps to exported hardware', () => {
  for (const [asset, cases] of [
    ['etch-chamber-fdc', [['etch']]],
    ['pecvd-chamber-doe', [['deposition']]],
    ['bridge-hardware', roles.map(role=>['bridge',role.id])],
  ]) {
    const raw=fs.readFileSync(path.join(root,'media',asset+'.glb'));
    const model=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
    const nodes=new Set(model.nodes.map(node=>node.name));
    for (const {name,extras} of model.nodes.filter(node=>node.extras?.explode)) {
      const travel=extras.inspectionTravel;
      assert.ok(travel?.length===3 && travel.every(Number.isFinite) && travel.some(value=>value!==0),
        `Missing inspection travel for ${name} in ${asset}`);
    }
    for (const args of cases) {
      const {phases}=caseStory(...args).comparison;
      for (const phase of phases) {
        assert.ok(nodes.has(phase.frameTarget), `Missing ${phase.frameTarget} in ${asset}`);
        if (phase.marker) assert.ok(nodes.has(phase.marker), `Missing ${phase.marker} in ${asset}`);
        for (const motion of [].concat(phase.movement ?? [])) {
          assert.ok(nodes.has(motion.pivot ?? motion.part), `Missing moving part in ${asset}`);
        }
      }
    }
  }
});

test('Local Evidence Advisor retrieves verified technical and role records', () => {
  assert.equal(findEvidence('What failed on SECOM real factory data?')?.id, 'benchmark');
  assert.equal(findEvidence('Why keep gas ratio when film is flat?')?.id, 'interaction');
  assert.equal(findEvidence('Generac revision mismatch')?.id, 'generac');
  assert.equal(findEvidence('Banco guide pins')?.id, 'banco');
  assert.equal(findEvidence(''), null);
  assert.equal(findEvidence('unrelated banana'), null);
});

function jpegSize(bytes) {
  assert.equal(bytes.readUInt16BE(0), 0xffd8);
  let offset = 2;
  while (offset + 8 < bytes.length) {
    const marker = bytes.readUInt16BE(offset);
    if (marker === 0xffc0 || marker === 0xffc2) {
      return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
    }
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  assert.fail('No image dimension marker');
}

test('Public gallery links seven distinct native 8K image pairs without eagerly loading them', () => {
  const html = runtimeContents('gallery.html').toString('utf8');
  const landing = runtimeContents('index.html').toString('utf8');
  assert.ok(landing.includes(`./gallery.html?v=${release}`));
  const rendered = [...html.matchAll(/href="\.\/studio\/([^"?]+-8k\.jpg)\?v=/g)];
  assert.equal(rendered.length, 14);
  assert.equal(new Set(rendered.map(link => link[1])).size, 14);
  for (const study of ['etch', 'deposition', ...roles.map(role => role.id)]) {
    const assembled = fs.readFileSync(path.join(root, 'studio', `${study}-assembled-8k.jpg`));
    const exploded = fs.readFileSync(path.join(root, 'studio', `${study}-exploded-8k.jpg`));
    assert.deepEqual(jpegSize(assembled), [7680, 4320]);
    assert.deepEqual(jpegSize(exploded), [7680, 4320]);
    assert.ok(!assembled.equals(exploded), `Identical poses for ${study}`);
    assert.deepEqual(jpegSize(fs.readFileSync(path.join(root, 'studio', `${study}-preview.jpg`))), [960, 540]);
  }
  assert.equal((html.match(/<img [^>]*-preview\.jpg/g) ?? []).length, 7);
  assert.doesNotMatch(html, /<img [^>]*-8k\.jpg/);
});

test('Blender models, renders, and dist bundle exist with zero disallowed tokens', () => {
  for (const rel of runtimeFiles) {
    const src = path.join(root, rel);
    const dst = path.join(root, 'dist', rel);
    assert.ok(fs.statSync(src).isFile(), `Missing source file: ${rel}`);
    assert.ok(fs.statSync(dst).isFile(), `Missing dist file: ${rel}`);
    assert.ok(runtimeContents(rel).equals(fs.readFileSync(dst)), `Stale dist file: ${rel}`);
    if (rel.endsWith('.glb') || rel.endsWith('.png')) {
      assert.ok(fs.statSync(src).size > 50000, `Suspiciously small binary asset: ${rel}`);
    }
    if (/^artifacts-qa\/(etch-chamber-fdc|pecvd-chamber-doe)-(closed|exploded)\.png$/.test(rel)) {
      const image = fs.readFileSync(src);
      assert.equal(image.toString('ascii', 12, 16), 'IHDR', `Missing PNG image header: ${rel}`);
      assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [3840, 2160], `Unexpected chamber still dimensions: ${rel}`);
    }
    if (/^artifacts-qa\/bridge-.+-(studio|exploded)\.jpg$/.test(rel)) {
      assert.deepEqual(jpegSize(fs.readFileSync(src)), [3840, 2160], `Unexpected studio dimensions: ${rel}`);
    }
  }

  const forbidden = new RegExp(
    [
      'mic' + 'ron',
      'm' + 'tv',
      'fab' + '-6',
      'fab' + '_6',
      'jr11' + '5020',
      'swab' + 'nam',
      'chang ' + 'yoon',
      'te' + 'jas',
      'mal' + 'colm',
      'inter' + 'view',
      'can' + 'didate',
      '\\u2014',
      '\\u2013',
    ].join('|'),
    'i'
  );
  const checkExts = new Set(['.html', '.css', '.js', '.mjs', '.svg', '.json', '.md', '.py', '.txt']);
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      if (['vendor', 'fonts', 'dist', '.runtime', 'node_modules'].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (checkExts.has(path.extname(entry.name)) && entry.name !== 'build.mjs' && entry.name !== 'workbench.test.mjs') {
        const text = fs.readFileSync(full, 'utf8');
        const hit = forbidden.exec(text);
        assert.equal(hit, null, `Disallowed token "${hit?.[0]}" in ${full}`);
      }
    }
  };
  walk(root);
});
