import { evidenceLinks, roles } from "./models.js";

const library = [
  {
    id: "hold", question: "Why hold the chamber at wafer 8?",
    terms: ["hold", "interlock", "containment", "scrap", "cost", "192", "441600", "dispatch", "ocap", "wafer 8", "out of control action plan"],
    text: "A hold stops the next wafer entering a suspect chamber, like closing a faulty checkout lane. I modeled an out-of-control action plan using the moving-average or multivariate alarm. Its first signal was on affected wafer 8. At $2,300 per wafer, protecting 192 of 200 wafers avoided $441,600 of modeled scrap, before the cost of false holds. The signal came 8.4 minutes into the trace. Modeled dispatch detection fell from 18.5 to 0.7 hours. Direct containment fell from 38.0 to 11.2 hours, while the end-to-end cycle including downstream queues fell from 178.0 to 151.2 hours.",
    link: evidenceLinks.etch + "/blob/main/simulator/containment_analysis.py", source: "Chamber containment model",
  }, {
    id: "drift", question: "Which detector caught the gas drift first?",
    terms: ["first detector", "catch drift", "cusum", "ewma", "shewhart", "drift", "slow leak", "six", "delay", "gas flow", "warning", "exc 003", "cumulative sum"],
    text: "A drifting gas valve can add a little extra chlorine on every wafer. I compared the readings to the first 250 healthy wafers. The cumulative sum added small excesses like tallying overcharges. It first tripped with six wafers of delay (affected wafer 7). The exponentially weighted moving average needed seven wafers of delay, and the single-reading Shewhart chart needed 13. I measured 97% recall for the cumulative sum, meaning it flagged 194 of the 200 affected wafers in this simulation.",
    link: evidenceLinks.etch + "/blob/main/simulator/spc_anomaly_engine.py", source: "Detector logic and definitions",
  }, {
    id: "reset", question: "Why reset detector memory after a repair?",
    terms: ["reset", "maintenance", "repair", "pm", "memory", "2 15", "qualification"],
    text: "A moving average remembers yesterday's readings, much like a thermostat reacts slowly to an open window. After the simulated repair, old drift remained in the detector's memory. I modeled resetting the exponentially weighted moving average at the known end of the injected fault. The share of healthy wafers that triggered false alarms fell from 2.15% to 0.00%. The separate rule that combines this average with a check across sensors still flagged 15 of 650 healthy records. On a physical tool I would tie a reset to a documented repair and successful qualification.",
    link: evidenceLinks.etch + "/blob/main/simulator/spc_anomaly_engine.py", source: "Simulated maintenance reset",
  }, {
    id: "benchmark", question: "What failed on the real factory data?",
    terms: ["secom", "uci", "benchmark", "failed", "didn t work", "did not work", "future", "glitch", "leakage", "random forest", "false alarms", "precision", "auc", "classification", "holdout"],
    text: "A sensor can jump even when a wafer is healthy. On the University of California, Irvine semiconductor manufacturing dataset (SECOM), a fixed principal component analysis model falsely flagged 27.0% of healthy future wafers. Wafer 1320 had a squared reconstruction error of 1.44 billion, measuring how far its readings departed from learned sensor relationships. I fit scaling, cleaning and selection of 30 sensors within training splits. My random forest ranked failures above passing wafers with area under the receiver operating characteristic curve of 0.734 across five held-out splits and 0.645 on later production. Raising the forest threshold reduced pooled false alarms from 13.1% to 5.4% but also reduced the fraction of failures caught from 42.3% to 20.2%.",
    link: evidenceLinks.etch + "/blob/main/04_smart_fdc_classifier.py", source: "Real-data classifier",
  }, {
    id: "patterns", question: "How can several normal-looking signals reveal a fault?",
    terms: ["pca", "principal component", "hotelling", "residual", "q residual", "t2", "sensor relationship", "throttle", "patterns"],
    text: "Pressing a car's accelerator usually makes its speed rise. Two gauges can each look plausible while their combination is unusual. I learned four joint patterns from nine baseline sensors using principal component analysis. Hotelling's squared distance measures how far a run travels along the usual patterns. The Jackson-Mudholkar residual measures what those patterns cannot reconstruct. Their fitted limits were 13.81 and 9.94. In the four injected chamber faults, this method caught 87% of chlorine drift wafers and every affected wafer in the other three faults.",
    link: evidenceLinks.etch + "/blob/main/simulator/spc_anomaly_engine.py", source: "Multisensor chamber model",
  }, {
    id: "golden", question: "What makes the golden recipe more repeatable?",
    terms: ["golden", "recipe", "slsqp", "solver", "variance", "repeatable", "yield", "cpk", "capability", "monte carlo", "robustness", "spread"],
    text: "An even coating should stay even when a dial wobbles. I used sequential least squares programming to seek a flat operating region and protect four film limits. I then applied identical disturbances to 20,000 simulated wafers at each recipe. The squared spread in non-uniformity fell 16.0%, from 0.05208 to 0.04373 squared percentage points. The one-sided process capability index, a measure of clearance to the failure limit, rose from 0.51 to 2.96. The fraction meeting all four specifications on the first pass rose from 93.66% to a reported 99.64%. The exact second count is 19,929 of 20,000. In 1,801 trials the settings left the experimental range. I would confirm the recipe on physical wafers.",
    link: evidenceLinks.deposition + "/blob/main/03_robust_solver_fmea.py", source: "Optimization and repeatability study",
  }, {
    id: "interaction", question: "Why check gas ratio when the film is already flat?",
    terms: ["gas ratio", "gas mix", "refractive", "tradeoff", "anova", "power and pressure", "interaction", "t statistic", "p value", "86 5"],
    text: "Milk and water can have equally flat surfaces but different compositions. Likewise, a uniform film can still have the wrong chemistry. I found that power, pressure and their interaction accounted for 86.5% of the observed thickness non-uniformity variation. Gas ratio had a p-value of 0.0587 for non-uniformity, a measure of how unusual the fitted effect is under a no-effect model. Yet its change in refractive index was 69.14 times its estimated standard error, the strongest effect on this optical composition indicator.",
    link: evidenceLinks.deposition + "/blob/main/02_anova_and_diagnostics.py", source: "Four-response experiment analysis",
  }, {
    id: "experiment", question: "How did you check that the recipe fit generalizes?",
    terms: ["design", "doe", "factorial", "validation", "leave one out", "press", "loocv", "residual normality", "vif", "32 runs", "experiment"],
    text: "To isolate one change, repeat it under different conditions, like trying both oven temperatures on both shelves. I simulated all 32 low/high combinations of five knobs. I reserved each run in turn and predicted it from the other 31. The withheld predictions explained about 96.5% of the variation relative to predicting the mean. The variance inflation factor of 1.00 showed that changing one knob did not confound its estimated effect with another. A physical chamber would still need its own confirmation wafers.",
    link: evidenceLinks.deposition + "/blob/main/02_anova_and_diagnostics.py", source: "Leave-one-out validation",
  }, ...roles.map(role => ({
    id: role.id, question: `How does ${role.name} connect to a wafer factory?`,
    terms: [role.name, role.id, role.object, ...({
      generac: ["inverter", "revision", "supplier", "reconciliation", "power systems"],
      banco: ["brazing", "tube", "radiator", "guide pin", "fixture"],
      larsen: ["weld", "crawler", "inspection robot", "laser", "l t"],
      vindeep: ["calibration", "gauge", "milestone"],
      usc: ["warehouse", "inventory", "picking", "distribution", "bookstore"],
    }[role.id])],
    text: `${role.situation} ${role.action} ${role.ownership} ${role.result} ${role.equivalent}`,
    source: `${role.name} case in the cross-industry translator`,
  })),
];

const normalize = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const stopWords = new Set(["how","what","work","does","why","with","from","did","the","than","into","are","when","for","would","you","factory","wafer","wafers","about","use","its","can","which","makes","your","tell","me","quickly","have","will"]);

export function findEvidence(query) {
  const input = normalize(query);
  if (!input) return null;
  const framed = " " + input + " ";
  const tokens = new Set(input.split(" ").filter(t => t.length > 2 && !stopWords.has(t)));
  const ranked = library.map(entry => {
    if (normalize(entry.question) === input) return { entry, score: 1000 };
    const terms = entry.terms.map(normalize);
    const matches = terms.filter(term => framed.includes(" " + term + " "));
    const explicit = matches.reduce((sum, term) => sum + (term.includes(" ") ? 8 : 4), 0);
    const keywords = new Set(terms.join(" ").split(" ").filter(t => t.length > 2 && !stopWords.has(t)));
    const overlap = [...tokens].filter(t => keywords.has(t)).length;
    return { entry, score: explicit + overlap };
  }).sort((a, b) => b.score - a.score);
  return ranked[0].score >= 2 ? ranked[0].entry : null;
}

export function mountAdvisor(element) {
  element.innerHTML = `<section class="evidence-panel ep-advisor"><h3>Ask the evidence advisor</h3>
    <p class="ep-intro">Search the chamber study, recipe experiment and hardware cases. Answers come from the local evidence library.</p>
    <form class="ep-search"><label>Engineering question<input type="search" placeholder="What failed on the real factory data?" maxlength="250"></label><button class="ep-button ep-primary" type="submit">Ask</button></form>
    <div class="ep-suggestions" aria-label="Suggested questions"></div><div data-answer class="ep-answer" aria-live="polite"></div></section>`;
  const input = element.querySelector("input");
  const answer = element.querySelector("[data-answer]");
  const suggestions = element.querySelector(".ep-suggestions");
  function respond(query) {
    answer.replaceChildren();
    const entry = findEvidence(query);
    if (!entry) {
      answer.textContent = "No matching local evidence. Try a detector name, a recipe setting, or the name of a work experience.";
      return;
    }
    const title = document.createElement("h4");
    title.textContent = entry.question;
    const text = document.createElement("p");
    text.textContent = entry.text;
    const citation = document.createElement(entry.link ? "a" : "small");
    citation.className = "ep-source";
    citation.textContent = entry.source;
    if (entry.link) {
      citation.href = entry.link;
      citation.target = "_blank";
      citation.rel = "noopener noreferrer";
    }
    answer.append(title, text, citation);
  }
  [library[3], library[5], library[0]].forEach(entry => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = entry.question;
    button.onclick = () => { input.value = entry.question; respond(entry.question); };
    suggestions.append(button);
  });
  element.querySelector("form").onsubmit = event => { event.preventDefault(); respond(input.value); };
  return { ask(query) { input.value = query; respond(query); } };
}
