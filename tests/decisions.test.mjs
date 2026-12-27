import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {
  affectedCount, baselineRecipe, benchmarkCounts, compiledEvaluator, containmentAt,
  costPerWafer, evaluateTrials, firstWarning, goldenRecipe, holdWafer, inSpec, knobs,
  leadIn, patternDelay, predictRecipe, readTrials, responses, thresholds, trace, trialCount,
} from '../models.js';

test('Chlorine alarms use affected wafer numbers and distinguish a warning from a hold', () => {
  assert.equal(leadIn, 16);
  assert.equal(affectedCount, 200);
  assert.equal(trace[leadIn].offset, 0);
  for (const [signal, wafer] of [['sumAlarm', 7], ['weightedAlarm', 8], ['singleAlarm', 14]]) {
    const start = leadIn + wafer - 1;
    assert.equal(trace.slice(0, start).some(row => row[signal]), false, signal);
    assert.equal(trace[start][signal], true, signal);
    assert.equal(trace[start].offset, wafer - 1);
  }
  assert.equal(patternDelay + 1, 16);
  assert.equal(firstWarning, 7);
  assert.equal(holdWafer, 8);
  assert.equal(trace[leadIn + 7].wafer, 'WFR-0139-08');
  assert.equal(trace[leadIn + 8].weightedAlarm, false);
});

test('The hold includes wafer 8 and stays in effect while the original trace continues', () => {
  assert.equal(costPerWafer, 2300);
  for (const step of [0, 1, 6, 7, 8, 9, 14, 16, 200, 8, 7, 0]) {
    const decision = containmentAt(step);
    if (step < 8) {
      assert.deepEqual(decision, {exposed: step, protectedCount: 0, avoided: 0});
    } else {
      assert.deepEqual(decision, {exposed: 8, protectedCount: 192, avoided: 441600});
      assert.equal(decision.exposed * costPerWafer + decision.avoided, 460000);
    }
  }
  for (const step of [-1, 7.5, 201, NaN, Infinity, '8', null]) {
    assert.throws(() => containmentAt(step), RangeError);
  }
});

test('Each factory cutoff accounts for all passing and failing records in its own test group', () => {
  // Independent reference counts from tests/reproduce-benchmark.py.
  assert.deepEqual(thresholds, ['0.40', '0.45', '0.50']);
  for (const [sample, failures, passes, expected] of [
    ['later', 26, 463, [[0, 9, 26, 454], [0, 2, 26, 461], [0, 1, 26, 462]]],
    ['pooled', 104, 1463, [[44, 192, 60, 1271], [29, 124, 75, 1339], [21, 79, 83, 1384]]],
  ]) {
    thresholds.forEach((cutoff, i) => {
      const result = benchmarkCounts(sample, cutoff);
      const {caught, falseHolds, missed, cleared} = result;
      assert.deepEqual([caught, falseHolds, missed, cleared], expected[i], sample + ' ' + cutoff);
      assert.equal(result.failures, failures);
      assert.equal(result.passes, passes);
      assert.equal(caught + missed, failures);
      assert.equal(falseHolds + cleared, passes);
    });
  }
  for (const args of [['unknown', '0.45'], ['constructor', '0.40'], ['later', '0.55'], ['pooled', 0.4]]) {
    assert.throws(() => benchmarkCounts(...args), RangeError);
  }
});

const packed = readFileSync(new URL('../data/recipe-trials.bin', import.meta.url));
const binary = readFileSync(new URL('../data/recipe.wasm', import.meta.url));
const buffer = packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength);
const data = readTrials(buffer);

test('The saved disturbances match the original seed and row order', () => {
  assert.equal(trialCount, 20000);
  assert.equal(packed.length, trialCount * 9 * 4);
  assert.equal(createHash('sha256').update(packed).digest('hex'),
    '9e40ccfd279657626398d6819549aa5af42ee00f26418c1449184e16ecc116ee');
  assert.equal(data.length, trialCount * 9);
  assert.equal(data[0], packed.readFloatLE(0));
  assert.equal(data.at(-1), packed.readFloatLE(packed.length - 4));
});

test('Both evaluators reproduce the three recipes and count overlapping misses once', async () => {
  const compiled = await compiledEvaluator(data, binary);
  const changedMix = {...goldenRecipe, gas: 0.19};
  for (const [recipe, expected] of [
    [baselineRecipe, {passed: 18732, failed: 1268, outside: 0, misses: [1266, 0, 0, 3]}],
    [goldenRecipe, {passed: 19929, failed: 71, outside: 1801, misses: [0, 33, 0, 38]}],
    [changedMix, {passed: 15873, failed: 4127, outside: 1801, misses: [0, 0, 0, 4127]}],
  ]) {
    const nominal = predictRecipe(recipe);
    assert.ok(responses.every(spec => inSpec(nominal[spec.key], spec)));
    assert.deepEqual(evaluateTrials(recipe, data), expected);
    assert.deepEqual(compiled(recipe), expected);
  }
  assert.ok(predictRecipe(changedMix).nu < predictRecipe(goldenRecipe).nu);
});

test('Compiled C++ and JavaScript agree at all 32 experimental corners and after resetting', async () => {
  const compiled = await compiledEvaluator(data, binary);
  const before = compiled(baselineRecipe);
  assert.equal(knobs.length, 5);
  for (let mask = 0; mask < 32; mask++) {
    const recipe = Object.fromEntries(knobs.map(({key, min, max}, i) => [key, mask & (1 << i) ? max : min]));
    const result = compiled(recipe);
    assert.deepEqual(result, evaluateTrials(recipe, data), JSON.stringify(recipe));
    assert.equal(result.passed + result.failed, trialCount);
    assert.ok(result.outside > 0 && result.outside <= trialCount);
    assert.ok(result.misses.every(n => n >= 0 && n <= result.failed));
    assert.ok(result.misses.reduce((sum, n) => sum + n, 0) >= result.failed);
  }
  assert.deepEqual(compiled(baselineRecipe), before);
});

test('Film limits include the endpoints and reject missing or nonfinite readings', () => {
  for (const spec of responses) {
    for (const value of [NaN, Infinity, -Infinity, null, undefined]) assert.equal(inSpec(value, spec), false);
    for (const [end, step] of [[spec.min, -1e-6], [spec.max, 1e-6]]) {
      if (end === null) continue;
      assert.equal(inSpec(end, spec), true);
      assert.equal(inSpec(end + step, spec), false);
    }
  }
});

test('Malformed trials, missing controls and out-of-range settings cannot produce a result', async () => {
  assert.throws(() => readTrials(buffer.slice(0, -4)), /Incomplete recipe trials/);
  const corrupt = buffer.slice(0);
  new DataView(corrupt).setFloat32(corrupt.byteLength - 4, NaN, true);
  assert.throws(() => readTrials(corrupt), /Invalid trial value/);
  const short = data.subarray(0, data.length - 1);
  assert.throws(() => evaluateTrials(baselineRecipe, short), RangeError);
  await assert.rejects(compiledEvaluator(short, binary), RangeError);
  await assert.rejects(compiledEvaluator(data, binary.subarray(0, 2)), WebAssembly.CompileError);
  const compiled = await compiledEvaluator(data, binary);
  for (const {key, min, max, step} of knobs) {
    for (const value of [min - step, max + step, undefined, NaN, Infinity]) {
      const invalid = {...baselineRecipe, [key]: value};
      assert.throws(() => evaluateTrials(invalid, data), RangeError);
      assert.throws(() => compiled(invalid), RangeError);
    }
  }
});
