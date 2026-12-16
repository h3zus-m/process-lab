import {
  alarmDelays, baselineRecipe, educationAndSkills, evidenceLinks, excursions, fmeaRisks,
  goldenRecipe, inSpec, knobs, leadIn, lowerFlowLimit, predictRecipe, responses, roles,
  thresholds, trace, upperFlowLimit, weightedLimit,
} from "./models.js";

const action = (root, id) => root.querySelector(`[data-action="${id}"]`);
const source = (url, title) => `<a class="ep-source" href="${url}" target="_blank" rel="noopener noreferrer">${title} <span aria-hidden="true">&#8599;</span></a>`;
const btn = (id, label, primary = false) => `<button type="button" class="ep-button ${primary ? "ep-primary" : ""}" data-action="${id}">${label}</button>`;
const detail = (summary, body) => `<details class="ep-detail"><summary>${summary}</summary><div>${body}</div></details>`;
const small = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;

function lineChart(svg, exposed) {
  const rows = trace.slice(0, leadIn + exposed);
  const xEnd = Math.max(15, exposed - 1);
  const x = value => 37 + 263 * (value + leadIn) / (xEnd + leadIn);
  const floor = Math.floor(Math.min(lowerFlowLimit, ...rows.map(r => r.flow)) * 2) / 2;
  const ceil = Math.ceil(Math.max(upperFlowLimit + 0.15, ...rows.map(r => r.flow + 0.1)) * 2) / 2;
  const y = value => 102 - 84 * (value - floor) / (ceil - floor);
  const path = (key, className) => {
    const commands = rows.map((row, i) => `${i ? "L" : "M"}${x(row.offset).toFixed(2)} ${y(row[key]).toFixed(2)}`);
    return `<path class="${className}" d="${commands.join(" ")}"/>`;
  };
  const ticks = [floor, (ceil + floor) / 2, ceil].map(value =>
    `<line class="ep-grid" x1="37" x2="300" y1="${y(value)}" y2="${y(value)}"/><text x="32" y="${y(value) + 3}" text-anchor="end">${Number(value.toFixed(1))}</text>`
  ).join("");
  const last = rows.at(-1);
  const xZero = x(0);
  const startLabel = xZero - 37 >= 26 ? `<text x="37" y="118">-16</text>` : "";
  svg.innerHTML = `<title>Gas flow by wafer, with its weighted average and upper control limit. Latest flow ${last.flow.toFixed(2)} standard cubic centimeters per minute.</title>
    ${ticks}<line class="ep-onset" x1="${xZero}" x2="${xZero}" y1="15" y2="103"/>
    <line class="ep-limit" x1="37" x2="300" y1="${y(upperFlowLimit)}" y2="${y(upperFlowLimit)}"/>
    <line class="ep-avg-limit" x1="37" x2="300" y1="${y(weightedLimit)}" y2="${y(weightedLimit)}"/>
    ${path("flow", "ep-flow")}${path("weighted", "ep-weighted")}
    <circle cx="${x(last.offset)}" cy="${y(last.flow)}" r="3" class="ep-last"/>
    ${startLabel}<text x="${xZero}" y="118" text-anchor="${xZero - 37 < 26 ? "start" : "middle"}">0</text>
    <text x="300" y="118" text-anchor="end">${xEnd}</text>`;
}

const driftNotes = detail("How the detectors decide", `
  <p><b>Cumulative sum (CUSUM).</b> I add repeated small excesses, like tallying tiny overcharges on a bill. The first alarm came after six wafers of delay, on the seventh affected wafer. It flagged 194 of 200 affected wafers (97% recall), and every flagged wafer was affected (100% precision).</p>
  <p><b>Exponentially weighted moving average (EWMA).</b> Each wafer supplies 20% of the next average. The earlier average supplies 80%, like easing a thermostat toward a new reading. After preventive maintenance (PM), resetting this memory cut healthy-wafer false alarms from 2.15% to 0.00% in this simulation.</p>
  <p><b>Shewhart chart.</b> I compare each wafer to its usual flow. The upper control limit (UCL) is three standard deviations above the healthy average. One standard deviation measures typical scatter around that average. This check waits for a single large miss.</p>
  <p><b>Principal component analysis (PCA).</b> I summarized nine sensors using four patterns of joint movement. Hotelling's squared distance limit of 13.81 flags an unusually extreme setting along a familiar pattern. The Jackson-Mudholkar residual limit of 9.94 flags sensor combinations the patterns cannot explain, like a car accelerating while the accelerator is released. These limits apply to this fitted chamber.</p>
  <p>This multivariate check caught 87% of the drift wafers and all affected wafers in each of the other three injected faults. The other faults were a power-matching arc, a hunting throttle and a cooling seal leak across different chambers.</p>
  <p>${source(evidenceLinks.etch + "/tree/main/simulator", "Inspect simulator and detector logic")}</p>`);

function mountEtch(root, hooks) {
  const driftCase = excursions[2];
  const holdWafer = alarmDelays.weightedAlarm + 1;
  const firstWarning = alarmDelays.sumAlarm + 1;
  const replayStops = [[0, "Baseline"], [1, "Drift starts"], [firstWarning, "First warning"], [holdWafer, "Chamber hold"], [200, "Full trace"]];
  let exposed = 0;
  let timer = 0;
  let mode = "drift";
  let selected = 1;
  let activeExc = driftCase.id;
  let pmResetEnabled = true;
  root.innerHTML = `<div class="ep-header"><p class="ep-kicker">Fault detection</p><h3>Chamber telemetry</h3></div>
    <div class="ep-tabs" aria-label="Evidence track"><button data-action="drift" aria-pressed="true">Chamber simulation</button><button data-action="benchmark" aria-pressed="false">Factory benchmark</button></div>
    <div class="ep-track"></div>`;
  const area = root.querySelector(".ep-track");
  function stop() {
    if (timer) window.clearTimeout(timer);
    timer = 0;
  }
  function updateExcursionCard() {
    const item = excursions.find(e => e.id === activeExc);
    area.querySelectorAll("[data-exc]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.exc === item.id)));
    const box = area.querySelector("[data-exc-detail]");
    if (!box) return;
    box.innerHTML = `<div class="ep-row"><strong>${item.id}: ${item.fault}</strong><span class="ep-state">${item.tool}</span></div>
      <p class="ep-exc-summary">${item.summary}</p>
      <dl class="ep-sub-specgrid">
        <div><dt>Sensor signals</dt><dd>${item.drivers}</dd></div>
        <div><dt>Calculation per wafer</dt><dd>${item.sqlGrain}</dd></div>
        <div><dt>Detection / false-alarm rate</dt><dd>${item.recall} / ${item.fpr}</dd></div>
      </dl>`;
  }
  function selectExcursion(item, highlight = true) {
    activeExc = item.id;
    updateExcursionCard();
    hooks.setExcursion?.(highlight, item.parts, item.part);
  }
  function update() {
    const row = trace[leadIn + exposed - 1];
    const replayPosition = area.querySelector("[data-step]");
    replayPosition.value = exposed;
    replayPosition.setAttribute("aria-valuetext", exposed === 0 ? "Before drift" : `Affected wafer ${exposed} of 200`);
    area.querySelector("[data-flow]").textContent = row.flow.toFixed(2);
    area.querySelector("[data-count]").textContent = `${exposed} / 200 exposed wafers`;
    area.querySelector("[data-current-wafer]").textContent = row.wafer;
    area.querySelector("[data-state]").textContent = exposed >= holdWafer ? `Hold at wafer ${holdWafer}` : exposed > 0 ? "Drift active" : "Baseline";
    area.querySelector("[data-state]").dataset.active = String(exposed > 0);
    action(area, "run-excursion").textContent = timer ? "Pause replay" : exposed === 0 ? "Trigger gas drift (EXC-003)" : exposed === 200 ? "Replay drift (EXC-003)" : "Resume replay";
    action(area, "reset").disabled = exposed === 0 && !timer;
    lineChart(area.querySelector("svg"), exposed);
    area.querySelectorAll("[data-replay-stop]").forEach(button => {
      button.setAttribute("aria-pressed", String(Number(button.dataset.replayStop) === exposed));
    });
    area.querySelectorAll("[data-delay]").forEach(node => {
      const crossed = exposed > Number(node.dataset.delay);
      node.dataset.crossed = String(crossed);
      node.querySelector(".ep-check").textContent = crossed ? "Seen" : "Waiting";
    });
    area.querySelector("[data-hold]").hidden = exposed < holdWafer;
  }
  function move(value) {
    const wasActive = exposed > 0;
    exposed = Math.max(0, Math.min(200, value));
    if (activeExc !== driftCase.id || wasActive !== (exposed > 0)) selectExcursion(driftCase, exposed > 0);
    update();
  }
  function runExcursion() {
    if (mode !== "drift") choose("drift");
    stop();
    if (exposed === 200) move(0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      move(200);
      return;
    }
    const tick = () => {
      let advance = exposed < 16 ? 1 : 7;
      timer = exposed + advance < 200 ? window.setTimeout(tick, exposed < 16 ? 140 : 85) : 0;
      move(exposed + advance);
    };
    tick();
  }
  function updatePmToggle() {
    const btnReset = area.querySelector("[data-action='pm-reset']");
    const readout = area.querySelector("[data-pm-readout]");
    if (!btnReset || !readout) return;
    btnReset.setAttribute("aria-pressed", String(pmResetEnabled));
    readout.textContent = pmResetEnabled
      ? "0 of 650 healthy wafers flagged (0.00%). All 189 alarms were correct (100.0% precision)."
      : "14 of 650 healthy wafers flagged (2.15%). 189 of 203 alarms were correct (93.1% precision).";
    readout.dataset.warn = String(!pmResetEnabled);
  }
  function drift() {
    area.innerHTML = `<p class="ep-intro">A valve feeds chlorine into the chamber. If it slowly overfeeds, each wafer can lose a little more material, like a tap that gradually opens wider.</p>
      <div class="ep-instrument">
        <div class="ep-row"><h4>Chlorine flow replay (EXC-003)</h4><span class="ep-state" data-state>Baseline</span></div>
        <div class="ep-reading"><strong data-flow></strong><span>standard cubic centimeters<br>per minute</span></div>
        <div class="ep-legend"><span class="ep-raw-key">Wafer mean</span><span class="ep-avg-key">Weighted mean</span><span class="ep-limit-key">Single-wafer upper limit</span><span class="ep-avg-limit-key">Weighted upper limit</span></div>
        <svg viewBox="0 0 310 125" class="ep-chart" role="img" aria-label="Chlorine flow per wafer"></svg>
        <div class="ep-axis">Wafers since drift began</div>
      </div>
      <div class="ep-buttons">${btn("run-excursion", "Trigger gas drift (EXC-003)", true)}${btn("reset", "Reset")}</div>
      <div class="ep-scrub"><label for="drift-position">Replay position</label><output for="drift-position" data-count></output><input id="drift-position" type="range" data-step min="0" max="200" value="0" step="1"></div>
      <div class="ep-row ep-caption"><span data-current-wafer></span><span>Simulated chamber B / etcher 02</span></div>
      <div class="replay-stops" role="group" aria-label="Jump to a replay milestone">
        ${replayStops.map(([wafer, label]) => `<button type="button" data-replay-stop="${wafer}" aria-pressed="false"><strong>${label}</strong>${wafer > 0 ? `<small>Wafer ${wafer}</small>` : "<small>Before drift</small>"}</button>`).join("")}
      </div>
      <section class="ep-block"><h4>First alarm after drift starts</h4>
      <p class="ep-caption">The first affected wafer is wafer 1 in this list and offset 0 on the chart.</p>
      <ul class="ep-events">${[
        ["Cumulative sum (CUSUM)", alarmDelays.sumAlarm], ["Exponentially weighted moving average (EWMA)", alarmDelays.weightedAlarm],
        ["Single-wafer Shewhart", alarmDelays.singleAlarm], ["Principal component analysis (PCA)", 15],
      ].map(([name, delay]) => `<li data-delay="${delay}"><span class="ep-dot"></span><span>${name}</span><strong>Wafer ${delay + 1}</strong><span class="ep-check">Waiting</span></li>`).join("")}</ul></section>
      <div class="ep-hold" data-hold hidden><h4>Modeled chamber hold</h4><p>I used an out-of-control action plan (OCAP), a procedure for responding to an alarm. The rule held the chamber at wafer 8 when either the exponentially weighted moving average (EWMA) or principal component analysis (PCA) alarm fired. The replay follows the original trace so you can compare the later alarms.</p><dl class="ep-facts">
      ${small("Wafers protected", "192 / 200")}${small("Modeled scrap avoided", "$441,600")}${small("Modeled dispatch detection", "18.5 to 0.7 hours")}</dl></div>
      <section class="ep-block maintenance-comparison">
        <h4>Compare the reset after maintenance</h4>
        <p class="ep-caption">An exponentially weighted moving average keeps some memory of earlier readings, like a thermostat that smooths short temperature swings. After maintenance, that memory can still reflect the old process. Compare two recorded simulations to see what clearing it changes.</p>
        <div class="ep-buttons">${btn("pm-reset", "Clear detector memory after maintenance")}</div>
        <p class="ep-pm-note" data-pm-readout aria-live="polite"></p>
        <p class="ep-caption">Both settings caught 189 of 200 affected wafers. The toggle compares the recorded results while the replay follows the original trace.</p>
      </section>
      <section class="ep-block ep-exc-card"><div class="ep-row"><h4>Four simulated faults and their sensor signals</h4><span class="ep-state">180,000 readings</span></div>
        <p class="ep-caption">Inspect each affected part on the teaching model. Structured Query Language (SQL) groups readings from the main recipe step (STEP_2) into one row per wafer. A sigma here is one typical spread of a healthy signal. The chlorine replay uses case 003.</p>
        <div class="ep-tabs ep-exc-tabs" role="group" aria-label="Select simulated excursion">${excursions.map(e => `<button type="button" data-exc="${e.id}" aria-pressed="${e.id === activeExc}">${e.id}</button>`).join("")}</div>
        <div data-exc-detail aria-live="polite"></div>
      </section>
      ${detail("What the flow and hold mean", `<p>The gas unit (standard cubic centimeters per minute, sccm) counts how much gas would occupy a given volume at standard conditions. A typical healthy wafer receives about 150 standard cubic centimeters per minute. Excursion Case 003 (EXC-003) simulates eight affected lots with injected excess flow ranging from +0.55 to +10.60 in those same units.</p><p>I averaged 12 readings during the main processing step per wafer. Zero on the chart is the first affected wafer. The vertical scale changes to fit the visible history. The dotted upper line marks unusual flow relative to the first 250 healthy wafers.</p><p>The simulator contains 180,000 time-stamped readings across 5,000 wafers. At $2,300 per wafer, preventing 192 modeled losses reduces $460,000 of exposure by $441,600. Direct containment fell from 38.0 to 11.2 hours. Including downstream queues, the full cycle fell from 178.0 to 151.2 hours.</p>`)}
      ${driftNotes}`;
    area.querySelector("[data-step]").addEventListener("input", event => { stop(); move(Number(event.target.value)); });
    area.querySelectorAll("[data-replay-stop]").forEach(button => {
      button.onclick = () => { stop(); move(Number(button.dataset.replayStop)); };
    });
    action(area, "run-excursion").onclick = () => { if (timer) { stop(); update(); } else runExcursion(); };
    action(area, "reset").onclick = () => { stop(); move(0); };
    action(area, "pm-reset").onclick = () => { pmResetEnabled = !pmResetEnabled; updatePmToggle(); };
    area.querySelectorAll("[data-exc]").forEach(b => b.onclick = () => {
      const item = excursions.find(e => e.id === b.dataset.exc);
      if (item !== driftCase) {
        stop();
        move(0);
      }
      selectExcursion(item);
    });
    updateExcursionCard();
    updatePmToggle();
    update();
  }
  function benchmark() {
    area.innerHTML = `<p class="ep-intro">A factory records hundreds of readings per wafer, but anonymizes the sensor names. I tested whether readings can identify wafers that later fail inspection.</p>
      <div class="ep-instrument"><div class="ep-row"><h4>Real factory records</h4><span class="ep-state">Benchmark</span></div>
      <dl class="ep-facts">${small("Wafers", "1,567")}${small("Sensors", "590")}${small("Failures", "104")}</dl>
      <p class="ep-caption">University of California, Irvine semiconductor manufacturing dataset (SECOM).</p></div>
      <section class="ep-block"><h4>Where a fixed alarm failed</h4><p>One-sensor Shewhart limits caught 1.0% of all known failures and zero future failures. Principal component analysis on 436 sensors flagged 27.0% of healthy future wafers. A glitch at wafer 1320 produced a squared reconstruction error of 1.44 billion, like a faulty scale reporting a truck on a kitchen counter.</p></section>
      <section class="ep-block"><h4>Move the alarm threshold</h4><p>A forest of decision trees votes on each wafer. Requiring a higher score reduces holds while allowing more failures through. These counts pool predictions on held-out wafers across five training splits.</p>
      <div class="ep-tabs" aria-label="Minimum predicted failure score">${thresholds.map((t,i) => `<button data-score="${i}" aria-pressed="${selected===i}">${t.score}</button>`).join("")}</div>
      <dl class="ep-facts" data-benchmark-results aria-live="polite"></dl></section>
      ${detail("How I checked later production", `<p>I fit missing-value handling, robust scaling and selection of the 30 most informative sensors using each training split only. Robust scaling measures distance from the middle reading using the middle half of readings, so glitches have less influence.</p><p>The area under the receiver operating characteristic curve was 0.734 in five-fold cross-validation and 0.645 on a strictly later holdout. This score measures how often a randomly chosen failure ranks above a passing wafer. A score of 0.5 is chance. The future-only false-alarm comparison and pooled forest counts use different evaluation sets.</p><p>${source(evidenceLinks.etch + "/blob/main/04_smart_fdc_classifier.py", "Inspect the classifier")}</p>`)}`;
    const show = () => {
      const t = thresholds[selected];
      area.querySelectorAll("[data-score]").forEach((node,i) => node.setAttribute("aria-pressed", String(i === selected)));
      area.querySelector("[data-benchmark-results]").innerHTML = small("Healthy wafers flagged", t.falseAlarms) + small("Failures detected", t.recall) + small("True / false holds", `${t.caught} / ${t.falseHolds}`);
    };
    area.querySelectorAll("[data-score]").forEach(button => button.onclick = () => { selected = Number(button.dataset.score); show(); });
    show();
  }
  function choose(next) {
    stop();
    mode = next;
    action(root, "drift").setAttribute("aria-pressed", String(mode === "drift"));
    action(root, "benchmark").setAttribute("aria-pressed", String(mode === "benchmark"));
    if (mode === "drift") {
      drift();
      const item = excursions.find(e => e.id === activeExc);
      selectExcursion(item, exposed > 0 || item !== driftCase);
    } else {
      hooks.setExcursion?.(false);
      benchmark();
    }
  }
  action(root, "drift").onclick = () => choose("drift");
  action(root, "benchmark").onclick = () => choose("benchmark");
  drift();
  return { destroy: stop, runExcursion, selectBenchmark: () => choose("benchmark") };
}

function mountDeposition(root, hooks) {
  let recipe = { ...baselineRecipe };
  let comparisonVisible = false;
  const baseline = predictRecipe(baselineRecipe);
  const formatReading = (value, response) =>
    value.toFixed(response.digits) + (response.unit === "%" ? "%" : response.unit ? " " + response.unit : "");
  root.innerHTML = `<div class="ep-header"><p class="ep-kicker">Recipe optimization</p><h3>Film response explorer</h3></div>
    <p class="ep-intro">A wafer receives a glass coating, like a sheet receiving an even coat of spray paint. I modeled which settings keep it even while meeting three other requirements.</p>
    <div class="ep-buttons">${btn("golden", "Compare baseline vs. golden recipe", true)}${btn("baseline", "Restore baseline")}</div>
    <section class="ep-block"><div class="ep-row"><h4>Recipe settings</h4><span class="ep-state" data-recipe-label>Baseline</span></div>
    <div class="ep-knobs">${knobs.map(k => `<label for="ep-knob-${k.key}" class="ep-knob">
      <span>${k.label}</span><output data-setting="${k.key}" for="ep-knob-${k.key}"></output>
      <input type="range" id="ep-knob-${k.key}" data-knob="${k.key}" min="${k.min}" max="${k.max}" step="${k.step}" title="${k.help}">
    </label>`).join("")}</div></section>
    <section class="ep-block"><div class="ep-row"><h4>Predicted film properties</h4><span class="ep-state" data-passing></span></div>
      <div class="ep-gauges">${responses.map(r => `<div class="ep-gauge" data-gauge="${r.key}"><div class="ep-row"><span>${r.label}</span><output data-response="${r.key}"></output></div>
        <div class="ep-meter" aria-hidden="true"><i></i><b></b></div><div class="ep-row ep-caption"><span>${r.window}</span><span data-verdict></span></div>
        <div class="recipe-baseline" data-baseline hidden><span>Baseline</span><span>${formatReading(baseline[r.key], r)}</span></div></div>`).join("")}</div></section>
    <section class="ep-comparison" hidden data-comparison><h4>Same disturbances, two recipes</h4>
      <p>I applied the same random disturbances to 20,000 simulated wafers per recipe. This compares repeatability with the same test, like driving two cars over the same bumps. The gauges above predict one exact set of settings. The table averages across jittered settings, so the baseline gauge reads 2.81% while the simulated average is 2.80%.</p>
      <table><caption>Published simulation results</caption><thead><tr><th>Property</th><th>Baseline</th><th>Golden</th></tr></thead><tbody>
        <tr><th>Mean non-uniformity</th><td>2.80%</td><td>1.29%</td></tr>
        <tr><th>Variance</th><td>0.05208</td><td>0.04373</td></tr>
        <tr><th>Process capability index</th><td>0.51</td><td>2.96</td></tr>
        <tr><th>Four-specification first-pass yield</th><td>93.66%</td><td>99.64%</td></tr>
      </tbody></table>
      <p>Variance is the squared spread of non-uniformity across wafers, in squared percentage points. It fell 16.0%, close to the 15.95% calculated by propagating input variation through the model.</p>
      <p>The one-sided process capability index (Cpk) divides the distance to the upper limit by three typical spreads. A bigger gap gives more room for noise. First-pass yield (FPY) counts wafers meeting all four requirements simultaneously, a gain of 5.98 percentage points. Modeled failure modes and effects analysis (FMEA) risk priority numbers (RPN: severity times occurrence times detection difficulty) fell by 80.0% to 86.7% across the four failure modes.</p></section>
    <section class="ep-block ep-proof-card"><div class="ep-row"><h4>Experiment fit and modeled risk</h4><span class="ep-state">32 settings combinations</span></div>
      <dl class="ep-facts ep-proof-stats">
        ${small("Unevenness variation due to power, pressure and their interaction", "86.5%")}${small("Gas ratio: unevenness probability value / optical response effect-to-uncertainty ratio", "0.0587 / 69.14")}${small("Held-out fit / variance inflation factor / Shapiro-Wilk statistic", "0.9647 / 1.00 / 0.9875")}
      </dl>
      <ul class="ep-fmea-list">${fmeaRisks.map(r => `<li><div class="ep-row"><strong>${r.mode}</strong><span class="ep-fmea-rpn">${r.baseRpn} -&gt; ${r.optRpn} (${r.reduction})</span></div><small>${r.control}</small></li>`).join("")}</ul>
    </section>
    ${detail("What the controls and units mean", `${knobs.map(k => `<p><b>${k.label}.</b> ${k.help}</p>`).join("")}${responses.map(r => `<p><b>${r.label}.</b> ${r.help}</p>`).join("")}`)}
    ${detail("Why the settings work together", `<p>Using a design of experiments (DOE) plan, I tested both ends of five settings in all 32 combinations, like baking every combination of two oven temperatures and two shelf heights. I used ordinary least squares (OLS) to fit the model by minimizing squared gaps between measured and predicted film properties.</p>
      <p>Analysis of variance (ANOVA) attributed 86.5% of the observed non-uniformity variation to power, pressure and their interaction. An interaction means changing power has a different effect depending on pressure.</p>
      <p>Gas ratio was marginal for non-uniformity (p-value 0.0587) but the strongest factor for refractive index (absolute t-statistic 69.14). The p-value asks how unusual an effect this large would be if the term had no effect under the model. The t-statistic measures the fitted change in units of its uncertainty. A knob that barely changes flatness can still spoil the chemistry.</p>
      <p>Leave-one-out cross-validation (LOOCV) gave a prediction error sum of squares (PRESS) coefficient of determination of 0.9647: the withheld predictions accounted for about 96.5% of the variation versus predicting the mean. The Shapiro-Wilk statistic was 0.9875 (p-value 0.9650), consistent with bell-shaped prediction errors. The variance inflation factor (VIF) was 1.00: the balanced design separated the effects of the knobs.</p>
      <p>I used sequential least squares programming (SLSQP) to minimize expected non-uniformity and sensitivity to jitter, while leaving room inside the other specifications. The drawing illustrates the predicted unevenness; the fitted model supplies one non-uniformity value per recipe.</p>
      <p>${source(evidenceLinks.deposition + "/blob/main/data/ols_coefficients.csv", "Inspect the fitted coefficients")}</p>`)}`;
  function update(name) {
    const values = predictRecipe(recipe);
    const isBaseline = knobs.every(k => Math.abs(recipe[k.key] - baselineRecipe[k.key]) < 1e-6);
    action(root, "baseline").disabled = isBaseline;
    root.querySelector("[data-recipe-label]").textContent = name;
    knobs.forEach(k => {
      const input = root.querySelector(`[data-knob="${k.key}"]`);
      // Preserve the solver's precision internally while displaying the instrument setting.
      input.value = recipe[k.key];
      const reading = `${(Math.round((recipe[k.key] + 1e-10) * 10 ** k.digits) / 10 ** k.digits).toFixed(k.digits)} ${k.unit}`;
      input.setAttribute("aria-valuetext", reading);
      root.querySelector(`[data-setting="${k.key}"]`).textContent = reading;
    });
    let passing = 0;
    responses.forEach(r => {
      const value = values[r.key];
      const pass = inSpec(value, r);
      if (pass) passing++;
      const gauge = root.querySelector(`[data-gauge="${r.key}"]`);
      gauge.dataset.within = String(pass);
      const output = gauge.querySelector("output");
      output.textContent = formatReading(value, r);
      output.setAttribute("title", r.help);
      gauge.querySelector("[data-verdict]").textContent = pass ? "Within range" : "Outside range";
      gauge.querySelector("[data-baseline]").hidden = isBaseline;
      const scale = v => Math.max(0, Math.min(100, 100 * (v - r.axis[0]) / (r.axis[1] - r.axis[0])));
      const [lo, hi] = [scale(r.min ?? r.axis[0]), scale(r.max ?? r.axis[1])];
      const meter = gauge.querySelector(".ep-meter");
      meter.style.setProperty("--low", lo + "%");
      meter.style.setProperty("--high", hi + "%");
      meter.style.setProperty("--value", scale(value) + "%");
    });
    root.querySelector("[data-passing]").textContent = `${passing} / 4 in range`;
    root.querySelector("[data-comparison]").hidden = !comparisonVisible;
    hooks.setRecipe?.({ ...recipe }, values);
  }
  function applyGolden() {
    recipe = { ...goldenRecipe };
    comparisonVisible = true;
    update("Golden recipe");
  }
  action(root, "golden").onclick = applyGolden;
  action(root, "baseline").onclick = () => { recipe = { ...baselineRecipe }; comparisonVisible = false; update("Baseline"); };
  knobs.forEach(k => root.querySelector(`[data-knob="${k.key}"]`).addEventListener("input", event => {
    recipe[k.key] = Number(event.target.value);
    comparisonVisible = false;
    update("Custom recipe");
    hooks.focusPart?.(k.part);
  }));
  update("Baseline");
  return { applyGolden };
}

export function buildBridgeSvg(chart) {
  if (!chart?.bars?.length) return "";
  const rows = chart.bars.map(bar => {
    const width = bar.pct * 4.26;
    const hasBaseline = typeof bar.basePct === "number";
    const baseline = hasBaseline ? 2 + bar.basePct * 4.26 : null;
    const fill = bar.tone === "target" ? "#7951cb" : bar.tone === "delta" ? "#80516e" : bar.tone === "accent" ? "#636090" : "#777081";
    return `
      <div class="ep-bchart-row">
        <dt>${bar.label}</dt><dd>${bar.val}</dd>
        <svg class="ep-bchart" viewBox="0 0 430 16" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <rect x="2" y="4" width="426" height="8" rx="1.5" fill="#0d162a" stroke="#1e2d4a" stroke-width="0.6"/>
          <rect x="2" y="4" width="${width.toFixed(1)}" height="8" rx="1.5" fill="${fill}"/>
          ${hasBaseline ? `<line x1="${baseline.toFixed(1)}" y1="1" x2="${baseline.toFixed(1)}" y2="15" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="2.2 1.5"/>` : ""}
        </svg>
      </div>`;
  }).join("");
  return `
    <figure class="ep-bchart-wrap">
      <figcaption class="ep-bchart-head"><span>${chart.title}</span>${chart.bars.some(bar => typeof bar.basePct === "number") ? '<span class="ep-bchart-key">Dashed marker shows the earlier value</span>' : ""}</figcaption>
      <dl class="ep-bchart-data">${rows}</dl>
      <p class="ep-bchart-note">${chart.caption}</p>
    </figure>`;
}

function mountBridge(root, hooks) {
  let activeSubpart = null;
  let activeDossier = "physics";
  let activePillar = "all";
  const { rolePicker, partPicker } = hooks;
  rolePicker.innerHTML = `<h2 id="bridge-role-heading">Choose a case study</h2>
    <div class="ep-role-tabs" role="group" aria-labelledby="bridge-role-heading">${roles.map(r =>
      `<button type="button" data-role="${r.id}" aria-controls="bridge-role-detail" aria-pressed="false">${r.shortLabel || r.name}</button>`
    ).join("")}</div>`;
  root.innerHTML = `<article id="bridge-role-detail" data-role-detail class="ep-dossier"></article>
    ${detail("Education and engineering tools", educationAndSkills.map(item => `<p><b>${item.label}.</b> ${item.detail}</p>`).join(""))}`;

  function selectRole(id) {
    const role = roles.find(r => r.id === id);
    if (!role) return;
    activeSubpart = null;
    rolePicker.querySelectorAll("[data-role]").forEach(btn => {
      const selected = btn.dataset.role === id;
      btn.setAttribute("aria-pressed", String(selected));
    });
    const pillarRows = [
      ["r2r", "Yield, process stability and recipe transfer", role.pillars.r2r],
      ["fdc", "Fault detection and equipment checks", role.pillars.fdc],
      ["iot", "Factory data, calibration and carrier tracking", role.pillars.iot],
      ["ops", "Operations, cost and release decisions", role.pillars.ops],
    ];
    const render = () => {
      const detailPanel = root.querySelector("[data-role-detail]");
      partPicker.innerHTML = `<section class="ep-isolation-card" aria-labelledby="bridge-parts-heading">
          <div class="ep-row">
            <h3 id="bridge-parts-heading">Inspect a part</h3>
            <button type="button" class="ep-reset-sub" data-subpart-reset aria-pressed="true">Full assembly</button>
          </div>
          <div class="ep-subpart-list" role="group" aria-labelledby="bridge-parts-heading">${role.subparts.map(([key, label]) =>
            `<button type="button" data-subpart="${key}" aria-pressed="false">${label}</button>`
          ).join("")}</div>
          <p class="ep-fallback-note">The prepared still shows this assembly from a fixed angle. The part buttons update the notes below.</p>
          <div class="ep-subpart-spec" data-subpart-desc aria-live="polite"></div>
        </section>`;
      detailPanel.innerHTML = `
        <header class="ep-dossier-top">
          <div class="ep-row ep-meta-row">
            <span class="ep-kicker">${role.division || role.object}</span>
            <span class="ep-tag">${role.statusTag || role.period}</span>
          </div>
          <h2>${role.headline}</h2>
          <p class="ep-role-subline"><strong>${role.roleTitle}</strong> &middot; ${role.name} &middot; ${role.location} &middot; ${role.period}</p>
          <p class="ep-thesis">${role.thesis}</p>
          <dl class="ep-kpi-strip">${(role.kpis || []).map(([val, lbl, sub]) =>
            `<div class="ep-kpi-cell"><dt>${lbl}</dt><dd>${val}<small>${sub}</small></dd></div>`
          ).join("")}</dl>
          <div class="ep-dossier-actions">
            <button type="button" class="ep-button ep-primary" data-trigger="story-open" aria-haspopup="dialog">Open process film</button>
            <button type="button" class="ep-button" data-trigger="compare-open" aria-haspopup="dialog">Compare 3 phases</button>
          </div>
        </header>

        ${buildBridgeSvg(role.chart)}
        ${detail("Voiceover script", `<p>${role.narration}</p>`)}

        <section class="ep-brief-tabs-box">
          <div class="ep-tabs" role="group" aria-label="Engineering depth">
            <button type="button" data-dossier-tab="physics" aria-controls="bridge-physics" aria-pressed="true">Problem &amp; physics</button>
            <button type="button" data-dossier-tab="method" aria-controls="bridge-method" aria-pressed="false">Method &amp; trade-offs</button>
            <button type="button" data-dossier-tab="ownership" aria-controls="bridge-ownership" aria-pressed="false">Ownership &amp; data</button>
          </div>
          <dl class="ep-brief-pane" id="bridge-physics" data-dossier-pane="physics">
            <div class="ep-pane-row"><dt>Physical context &amp; first principles</dt><dd>${role.situation}</dd></div>
            <div class="ep-pane-row"><dt>Root failure mechanism</dt><dd>${role.problem}</dd></div>
            <div class="ep-pane-row"><dt>Reported outcome and next step</dt><dd>${role.result} Next control step: ${role.next}</dd></div>
          </dl>
          <div class="ep-brief-pane" id="bridge-method" data-dossier-pane="method" hidden>
            <ol class="ep-step-list">${(role.steps || []).map(([title, desc]) =>
              `<li><strong>${title.replace(/^\d+\.\s*/, "")}:</strong> ${desc}</li>`
            ).join("")}</ol>
            <div class="ep-tradeoff-box"><strong>Accepted engineering trade-off:</strong> ${role.tradeoff}</div>
          </div>
          <div class="ep-brief-pane" id="bridge-ownership" data-dossier-pane="ownership" hidden>
            <div class="ep-own-grid">
              <div class="ep-own-col"><h5>Direct individual scope (I)</h5><p>${role.ownership}</p></div>
              <div class="ep-own-col"><h5>Partner &amp; sign-off scope (Team)</h5><p>${role.partnerScope}</p></div>
            </div>
            <p class="ep-provenance-note"><strong>Metric provenance:</strong> ${role.provenance}</p>
            <p class="ep-provenance-note">The model illustrates how the parts fit and move. Use the case notes for measurements.</p>
          </div>
        </section>

        <section class="ep-hold ep-stakeholder-box">
          <div class="ep-row"><h3>Apply it in a wafer factory</h3><span class="ep-state" data-pillar-state>All 4 lenses</span></div>
          <p class="ep-transfer-lead">${role.equivalent}</p>
          <div class="ep-tabs ep-pillar-tabs" role="group" aria-label="Select stakeholder perspective">
            <button type="button" data-pillar="all" aria-pressed="true">All</button>
            <button type="button" data-pillar="r2r" aria-pressed="false">Process stability</button>
            <button type="button" data-pillar="fdc" aria-pressed="false">Fault detection</button>
            <button type="button" data-pillar="iot" aria-pressed="false">Factory data</button>
            <button type="button" data-pillar="ops" aria-pressed="false">Operations</button>
          </div>
          <dl class="ep-pillars">${pillarRows.map(([k, title, text]) =>
            `<div data-pillar-row="${k}"><dt>${title}</dt><dd>${text}</dd></div>`
          ).join("")}</dl>
        </section>
        ${detail("Domain glossary & first-principles units", role.glossary.map(([term, meaning]) => `<p><b>${term}.</b> ${meaning}</p>`).join(""))}`;

      const subpartButtons = partPicker.querySelectorAll("[data-subpart]");
      const resetSubBtn = partPicker.querySelector("[data-subpart-reset]");
      const dossierButtons = detailPanel.querySelectorAll("[data-dossier-tab]");
      const dossierPanes = detailPanel.querySelectorAll("[data-dossier-pane]");
      const pillarButtons = detailPanel.querySelectorAll("[data-pillar]");
      const visiblePillars = detailPanel.querySelectorAll("[data-pillar-row]");
      const pillarState = detailPanel.querySelector("[data-pillar-state]");

      function updateSubparts() {
        const selected = role.subparts.find(([key]) => key === activeSubpart);
        resetSubBtn.setAttribute("aria-pressed", String(!activeSubpart));
        subpartButtons.forEach(btn => btn.setAttribute("aria-pressed", String(btn.dataset.subpart === activeSubpart)));
        const box = partPicker.querySelector("[data-subpart-desc]");
        if (!selected) {
          box.innerHTML = `<p class="ep-sub-summary">Select a part to see what it does and how it can fail.</p>`;
          return;
        }
        const meta = selected[3];
        box.innerHTML = `<p class="ep-sub-summary">${selected[2]}</p>` + (meta ? `<dl class="ep-sub-specgrid"><div><dt>Design context</dt><dd>${meta.spec}</dd></div><div><dt>Failure mode</dt><dd>${meta.failure}</dd></div><div><dt>Control gate</dt><dd>${meta.gate}</dd></div></dl>` : "");
      }

      function updateDossier() {
        dossierButtons.forEach(btn => btn.setAttribute("aria-pressed", String(btn.dataset.dossierTab === activeDossier)));
        dossierPanes.forEach(p => { p.hidden = p.dataset.dossierPane !== activeDossier; });
      }

      function updatePillars() {
        const names = { all: "All 4 lenses", r2r: "Process stability", fdc: "Fault detection", iot: "Factory data", ops: "Operations" };
        pillarState.textContent = names[activePillar] || "Selected lens";
        pillarButtons.forEach(btn => btn.setAttribute("aria-pressed", String(btn.dataset.pillar === activePillar)));
        visiblePillars.forEach(row => { row.hidden = activePillar !== "all" && row.dataset.pillarRow !== activePillar; });
      }

      resetSubBtn.onclick = () => { activeSubpart = null; hooks.focusSubpart?.(null); updateSubparts(); };
      subpartButtons.forEach(btn => btn.onclick = () => {
        const chosen = btn.dataset.subpart;
        activeSubpart = activeSubpart === chosen ? null : chosen;
        hooks.focusSubpart?.(activeSubpart);
        updateSubparts();
      });
      dossierButtons.forEach(btn => btn.onclick = () => { activeDossier = btn.dataset.dossierTab; updateDossier(); });
      pillarButtons.forEach(btn => btn.onclick = () => { activePillar = btn.dataset.pillar; updatePillars(); });
      detailPanel.querySelectorAll("[data-trigger]").forEach(btn => btn.onclick = () => document.getElementById(btn.dataset.trigger)?.click());
      updateSubparts();
      updateDossier();
      updatePillars();
    };
    hooks.setRole?.(id, role.object);
    hooks.focusSubpart?.(null);
    render();
  }
  rolePicker.querySelectorAll("[data-role]").forEach(btn => btn.onclick = () => selectRole(btn.dataset.role));
  selectRole("generac");
  return { selectRole };
}

export function renderStationPanel(stationId, element, hooks = {}) {
  element.replaceChildren();
  const root = document.createElement("section");
  root.className = "evidence-panel";
  element.append(root);
  if (stationId === "bridge") return mountBridge(root, hooks);
  if (["deposition", "film", "pecvd"].includes(stationId)) return mountDeposition(root, hooks);
  return mountEtch(root, hooks);
}
