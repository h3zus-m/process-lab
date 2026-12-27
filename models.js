import { baseline, coefficients, flowSamples, solverRecipe } from "./data/chamber-evidence.js";

export const evidenceLinks = {
  etch: "https://github.com/h3zus-m/semiconductor-fdc-workbench",
  deposition: "https://github.com/h3zus-m/thin-film-doe-yield-optimizer",
};

export const knobs = [
  { key: "power", label: "Radio-frequency power", unit: "watts", min: 800, max: 1200, step: 1, digits: 1, part: "RF_Power_Supply", help: "Watts measure how quickly electrical energy enters the gas, like the power setting on a microwave." },
  { key: "pressure", label: "Chamber pressure", unit: "Torr", min: 2, max: 4.5, step: 0.001, digits: 2, part: "Chamber_Vacuum_Body", help: "Torr measure the push of gas on a surface. Packing more gas into the same space makes collisions more frequent, like people moving through a crowded room." },
  { key: "gas", label: "Silane / nitrous oxide", unit: "ratio", min: 0.12, max: 0.22, step: 0.0001, digits: 3, part: "Gas_Mixing_Manifold_SiH4_N2O", help: "Divide silane flow by nitrous oxide flow, like measuring syrup against water. This unitless mix changes the material the chamber deposits." },
  { key: "spacing", label: "Electrode gap", unit: "thousandths of an inch", min: 350, max: 500, step: 0.05, digits: 1, part: "Showerhead_Electrode_Gap", help: "A mil is one thousandth of an inch. The distance above the wafer changes how material spreads, like moving a spray nozzle closer to a surface." },
  { key: "temperature", label: "Platen temperature", unit: "degrees Celsius", min: 380, max: 440, step: 0.1, digits: 1, part: "Heated_Platen_300mm", help: "Degrees Celsius tell how hot the wafer support is. Like heating a pan, this affects what happens when material lands on the surface." },
];

export const baselineRecipe = Object.freeze({ power: 1050, pressure: 3.575, gas: 0.175, spacing: 425, temperature: 395 });
export const goldenRecipe = Object.freeze({ ...solverRecipe });
export const responses = [
  { key: "nu", label: "Thickness non-uniformity", unit: "%", digits: 2, min: null, max: 3.15, axis: [0, 5.4], window: "At most 3.15%", help: "A percent describes parts out of 100. This measures how uneven the coating is across one wafer. A thinner edge can make devices behave differently." },
  { key: "rate", label: "Growth rate", unit: "nanometers/minute", digits: 1, min: 450, max: null, axis: [250, 850], window: "At least 450", help: "Nanometers per minute measure film thickness added each minute. A nanometer is a billionth of a meter. Slow growth ties up the chamber." },
  { key: "stress", label: "Film stress", unit: "megapascals", digits: 1, min: -150, max: -50, axis: [-260, 40], window: "-150 to -50", help: "Megapascals measure internal force per area. Negative values mean compression, like a spring squeezed together. Too much can bend a wafer." },
  { key: "index", label: "Refractive index", unit: "", digits: 4, min: 1.455, max: 1.465, axis: [1.43, 1.49], window: "1.455 to 1.465", help: "Divide light speed in a vacuum by light speed in the film. This unitless ratio changes with the film's composition, much like a straw appears displaced in water." },
];

function codedSettings(recipe) {
  return knobs.map(({ key, min, max }) => (recipe[key] - (max + min) / 2) / ((max - min) / 2));
}

function predict(row, settings) {
  let value = row[0];
  for (let i = 0; i < settings.length; i++) value += row[i + 1] * settings[i];
  return value + row[6] * settings[0] * settings[1];
}

export function predictRecipe(recipe) {
  const coded = codedSettings(recipe);
  return Object.fromEntries(responses.map(({key}) => [key, predict(coefficients[key], coded)]));
}

export function inSpec(value, spec) {
  return Number.isFinite(value) && (spec.min === null || value >= spec.min) && (spec.max === null || value <= spec.max);
}

export const trialCount = 20000;
const stride = knobs.length + responses.length;

// Same five setting deviations and four measurement errors for each recipe.
// The generator fixes the draw order and validates this packed copy against the source.
export function readTrials(buffer) {
  if (buffer.byteLength !== trialCount * stride * 4) throw new Error("Incomplete recipe trials");
  const view = new DataView(buffer);
  const data = new Float32Array(trialCount * stride);
  for (let i = 0; i < data.length; i++) {
    data[i] = view.getFloat32(i * 4, true);
    if (!Number.isFinite(data[i])) throw new Error("Invalid trial value");
  }
  return data;
}

export function evaluateTrials(recipe, data) {
  const base = codedSettings(recipe);
  if (base.some(value => !Number.isFinite(value) || Math.abs(value) > 1 + 1e-10))
    throw new RangeError("Set each control inside its experiment range");
  if (data.length !== trialCount * stride) throw new RangeError("Trial count changed");
  const x = base.slice();
  const curves = responses.map(({key}) => coefficients[key]);
  const misses = responses.map(() => 0);
  let passed = 0, outside = 0;
  for (let start = 0; start < data.length; start += stride) {
    let extrapolated = false, pass = true;
    for (let j = 0; j < base.length; j++) {
      x[j] = base[j] + data[start + j];
      if (Math.abs(x[j]) > 1) extrapolated = true;
    }
    if (extrapolated) outside++;
    for (let k = 0; k < responses.length; k++) {
      const reading = predict(curves[k], x) + data[start + base.length + k];
      if (!inSpec(reading, responses[k])) {
        misses[k]++;
        pass = false;
      }
    }
    if (pass) passed++;
  }
  return {passed, failed: trialCount - passed, outside, misses};
}

export async function compiledEvaluator(data, bytes) {
  if (data.length !== trialCount * stride) throw new RangeError("Trial count changed");
  const {instance} = await WebAssembly.instantiate(bytes);
  const engine = instance.exports;
  const memory = engine.memory.buffer;
  new Float32Array(memory, engine.samples(), data.length).set(data);
  new Float64Array(memory, engine.equations(), 28).set(responses.flatMap(r => coefficients[r.key]));
  new Float64Array(memory, engine.windows(), 8).set(responses.flatMap(r => [r.min ?? -Infinity, r.max ?? Infinity]));
  const counts = new Uint32Array(memory, engine.counts(), 6);
  return recipe => {
    const base = codedSettings(recipe);
    if (base.some(value => !Number.isFinite(value) || Math.abs(value) > 1 + 1e-10))
      throw new RangeError("Set each control inside its experiment range");
    engine.evaluate(...base);
    const [passed, outside, ...misses] = counts;
    return {passed, failed: trialCount - passed, outside, misses};
  };
}

export const leadIn = 16;
export const upperFlowLimit = baseline.mean + 3 * baseline.std;
export const lowerFlowLimit = baseline.mean - 3 * baseline.std;
export const weightedLimit = baseline.mean + 3.3 * baseline.std * Math.sqrt(0.2 / 1.8);
export function buildTrace() {
  let { z, positive, negative } = baseline;
  return flowSamples.map(([wafer, flow], i) => {
    z = 0.2 * flow + 0.8 * z;
    positive = Math.max(0, positive + flow - (baseline.mean + 0.5 * baseline.std));
    negative = Math.max(0, negative + (baseline.mean - 0.5 * baseline.std) - flow);
    return {
      wafer, flow, weighted: z, offset: i - leadIn,
      sumAlarm: Math.max(positive, negative) > 5 * baseline.std,
      weightedAlarm: z > weightedLimit || z < 2 * baseline.mean - weightedLimit,
      singleAlarm: flow > upperFlowLimit || flow < lowerFlowLimit,
    };
  });
}

export const trace = buildTrace();
export const alarmDelays = Object.fromEntries(["sumAlarm", "weightedAlarm", "singleAlarm"].map(key =>
  [key, trace.find(point => point.offset >= 0 && point[key]).offset]
));
// The nine-sensor event comes from the original model. Only the chlorine
// methods above can be reconstructed from the single displayed channel.
export const patternDelay = 15;
export const holdWafer = Math.min(alarmDelays.weightedAlarm, patternDelay) + 1;
export const firstWarning = alarmDelays.sumAlarm + 1;
export const affectedCount = trace.length - leadIn;
export const costPerWafer = 2300;
export function containmentAt(position) {
  if (!Number.isInteger(position) || position < 0 || position > affectedCount)
    throw new RangeError("Invalid replay position");
  const exposed = Math.min(position, holdWafer);
  const protectedCount = position >= holdWafer ? affectedCount - exposed : 0;
  return {exposed, protectedCount, avoided: protectedCount * costPerWafer};
}

// Test records, in the same order as tests/reproduce-benchmark.py.
// Each pair is [failures flagged, passes flagged] at the given cutoff.
export const thresholds = ["0.40", "0.45", "0.50"];
const samples = {
  later: {failures: 26, passes: 463, flags: [[0,9], [0,2], [0,1]]},
  pooled: {failures: 104, passes: 1463, flags: [[44,192], [29,124], [21,79]]},
};
export function benchmarkCounts(sample, score) {
  const index = thresholds.indexOf(score);
  if (index < 0 || !Object.hasOwn(samples, sample)) throw new RangeError("Unknown test selection");
  const {failures, passes, flags} = samples[sample];
  const [caught, falseHolds] = flags[index];
  return {failures, passes, caught, falseHolds, missed: failures - caught, cleared: passes - falseHolds};
}

export const roles = [
  {
    id: "generac",
    name: "Generac",
    shortLabel: "Generac",
    division: "Clean Energy Division · PWRmicro Program",
    roleTitle: "Supply Chain Intern",
    period: "June 2026 to present",
    location: "Santa Monica, California",
    statusTag: "Qualification pending",
    object: "PM-820 solar microinverter",
    headline: "Catch outdated part specifications before placing orders.",
    thesis: "A supplier can quote a part that fits the old drawing. I compared supplier quotes and drawing revisions before orders went out. The comparison identified an annual cost opportunity, pending engineering qualification.",
    narration: "Start with the sealed microinverter. It converts electricity from a solar panel into power a home can use. Isolate the circuit board and copper coils. The purchasing problem is like ordering a spare part against an old appliance manual. I compared quoted parts and approved drawing revisions. For the 20 parts in the detailed comparison, the difference between current and target quote totals was $1.248 million per year. Engineering still has to qualify the replacements before any savings can be counted. In a wafer factory, I would apply the same version check to the approved process instructions and the machine settings.",
    kpis: [
      ["$1.248 million", "Annual opportunity across 20 parts", "27.9% below the comparison baseline"],
      ["10,000 / 50,000 / 100,000", "Units per year in quote comparisons", "Supplier prices compared at the same volumes"],
      ["Pending", "Qualification status", "Engineering & reliability sign-off required"],
    ],
    chart: {
      kind: "waterfall",
      title: "Annual quote comparison for 20 priority parts",
      caption: "The résumé rounds the annual opportunity to 1.2 million United States dollars across more than 20 parts. The detailed quote comparison went from 4.472 million to 3.224 million United States dollars per year. Qualification remains pending.",
      bars: [
        { label: "Baseline quotes", val: "$4.472 million", pct: 100, tone: "base" },
        { label: "Identified delta (-27.9%)", val: "-$1.248 million", pct: 27.9, tone: "delta" },
        { label: "Target normalized", val: "$3.224 million", pct: 72.1, tone: "target" },
      ],
    },
    subparts: [
      [
        "Inverter_Circuit_Carrier",
        "Circuit board and copper coils",
        "Printed circuit assembly carrying SiC/MOSFET switches, copper toroidal inductors and capacitors; supplier specs must stay locked to active Engineering Change Orders (ECOs).",
        { spec: "Match the component list and its allowed dimensions to the approved drawing revision", failure: "Vendor quotes against superseded drawing revision or unapproved dielectric lot", gate: "Compare the approved drawing revision with the purchasing record before releasing the order" },
      ],
      [
        "Diecast_Inverter_Enclosure",
        "Die-cast aluminum chassis",
        "Sealed die-cast enclosure protecting rooftop electronics; dual-sourced castings require dimensional capability and thermal-transfer qualification across multi-tier suppliers.",
        { spec: "Modeled cast housing and weather-sealed cable interfaces", failure: "Tooling wear or unvalidated casting vendor quote omits salt-fog/thermal testing", gate: "Bottom-up 10k / 50k / 100k should-cost curve paired with reliability sign-off" },
      ],
      [
        "Inverter_Gasketed_Lid",
        "Finned cover and perimeter seal",
        "Precision finned thermal cover and perimeter elastomer seal releasing to line production only when incoming material lots and revision levels agree.",
        { spec: "Fin dissipation clearance + perimeter elastomer IP compression", failure: "Mismatched gasket material spec entered under stale purchasing record", gate: "Dual-source change control routed through Engineering Change Request (ECR) workflow" },
      ],
    ],
    situation: "A rooftop solar panel produces direct current (DC). The microinverter converts it to alternating current (AC, 60 cycles per second) that a home can use. Each sealed unit depends on approved components arriving together across bills of materials (BOMs) and requests for quotation (RFQs).",
    problem: "Purchasing and engineering records could disagree on part revision, price basis, lead time or supplier test limit across 20+ priority components. Ordering from the wrong version is like baking from yesterday's recipe.",
    action: "I wrote Excel and PowerShell checks that matched Enterprise Resource Planning (ERP) purchasing records against Arena product lifecycle management (PLM) revisions across standardized 10,000, 50,000 and 100,000 annual volume tiers. I analyzed supplier quotes, monitored lead times and coordinated engineering change orders and requests (ECO/ECR) for dual-sourcing readiness.",
    steps: [
      ["1. Normalize quote denominators", "Built bottom-up Excel cost sheets placing multi-vendor bids on identical 10k, 50k and 100k annual volume and lead-time tiers."],
      ["2. Script cross-system audits", "Authored PowerShell and tabular reconciliation checks matching Enterprise Resource Planning (ERP) lines directly against the approved product revisions in Arena."],
      ["3. Gate engineering change approvals", "Logged component workflow fields, flagged technical exceptions early and routed dual-sourcing options to engineering for formal sign-off."],
    ],
    tradeoff: "Dual-sourcing lowers single-vendor price lock-in by up to 27.9%, but introduces upfront reliability requalification cycles, tooling validation and revision-sync risk if commercial negotiations outrun locked engineering specifications.",
    ownership: "I authored the reconciliation scripts, bottom-up cost comparisons and standardized component workflow fields.",
    partnerScope: "Senior sourcing managers owned commercial negotiations; electrical/mechanical engineering teams owned technical sign-off and supplier qualification approvals.",
    provenance: "Resume reports rounded $1.2 million across 20+ components; detailed $4.472 million baseline / $3.224 million target bridge reflects the author’s aggregate comparison, pending qualification. The retained snapshot contains a separate set of quote lines.",
    result: "I flagged specification mismatches ahead of purchase order release. My comparison across 20 priority parts identified a $1.248 million annual opportunity between the $4.472 million baseline and the $3.224 million target. Qualification is pending.",
    next: "I would automate discrepancy checks nightly and at every engineering change gate.",
    equivalent: "Before releasing a wafer lot, compare the signed recipe, the chamber's loaded version and its alarm limits with the manufacturing execution system (MES).",
    pillars: {
      r2r: "Treat approved engineering revisions like golden recipe baselines: verify target specs and qualification status before allowing parameter changes downstream.",
      fdc: "Prevent silent alarm-limit drift after hardware or recipe updates by blocking production orders whenever configured thresholds disagree with master records.",
      iot: "Use automated PowerShell and tabular database joins to catch schema, unit or revision mismatches across Enterprise Resource Planning (ERP) and factory execution tables.",
      ops: "Never treat unvalidated vendor cost reductions as bankable savings; keep opportunity sizing explicitly gated behind technical qualification milestones and engineering change approval.",
    },
    glossary: [
      ["Direct vs. alternating current (DC / AC)", "Solar panels output steady one-way direct current; household power completes 60 full back-and-forth cycles per second."],
      ["Product lifecycle management and engineering change records", "Master engineering vault tracking approved drawings and change approvals before factory release."],
      ["Enterprise resource planning (ERP)", "Purchasing and inventory ledger issuing supplier orders that must stay synced with engineering revisions."],
    ],
  },
  {
    id: "usc",
    name: "University of Southern California bookstore distribution center",
    shortLabel: "University of Southern California",
    division: "Omnichannel Logistics & Supply Center",
    roleTitle: "Supply Chain Operations Assistant",
    period: "June to August 2025",
    location: "Los Angeles, California",
    statusTag: "Implemented",
    object: "Warehouse picking rack",
    headline: "Keep inventory records aligned with what is on the shelf.",
    thesis: "An inventory record is useful when it matches what is on the shelf. I counted items before checking the screen, then used picking records to help move busy items closer to packing.",
    narration: "Start with the picking rack. Count what is in the bin before you look at the inventory screen, like checking the cupboard before trusting a grocery list. I ran those counts, built an Excel check for receiving errors, and helped supervisors plan the shelf moves. In the case comparison, 18 percent of item types produced 79 percent of the picks. Those numbers describe different totals and tell us which items deserved the closest shelves. In a wafer factory, I would verify the carrier and its slot positions before releasing material to the next step.",
    kpis: [
      ["92.4% -> 98.4%", "Inventory record accuracy", ">98% sustained across 1,000+ stock-keeping units"],
      ["120 -> 102 min", "Restocking cycle (-15%)", "Intake error lines cut 4.8% -> 4.3% (-10%)"],
      ["18% of item types accounted for 79% of picks", "Pareto ABC velocity tiering", "-22% internal picker travel distance"],
    ],
    chart: {
      kind: "bars",
      title: "Physical-to-digital record integrity & transit compression",
      caption: "The résumé reports accuracy above 98% across more than 1,000 item types, 15% less time to restock, 10% fewer manual-entry exceptions, and 22% less travel distance. The initial readings are from the case brief.",
      bars: [
        { label: "Inventory match (pre -> post)", val: "92.4% -> 98.4%", pct: 98.4, basePct: 92.4, tone: "target" },
        { label: "Share of item types in the high-demand group", val: "18% of item types", pct: 18, tone: "accent" },
        { label: "Share of picks from that same group", val: "79% of picks", pct: 79, tone: "accent" },
        { label: "Pallet restock cycle cut", val: "120 -> 102 min (-15%)", pct: 85, basePct: 100, tone: "delta" },
      ],
    },
    subparts: [
      [
        "Warehouse_Count_Bin",
        "Blind-count forward tote",
        "Primary bin audited blindly (count physical stock before checking Enterprise Resource Planning balance) to stop human confirmation bias.",
        { spec: "30-40 randomized SKU blind cycle counts/day with Excel variance rules", failure: "Open balances bias pickers into confirming stale computer counts ('looks close enough')", gate: "Physical barcode scan & count recorded prior to exposing logical bin stock" },
      ],
      [
        "Warehouse_Stock_Bin",
        "Pareto golden-zone slot",
        "Waist-to-shoulder ergonomic fast-pick bay holding top-18% Class-A items generating 79% of outbound order lines.",
        { spec: "Grouping items by how often they are picked within primary packing corridor", failure: "Frequently picked items on distant shelves add walking to restocking", gate: "Relocate top-velocity stock-keeping units adjacent to dispatch zone with Excel bin-capacity checks" },
      ],
      [
        "Pick_Face_Shelf_and_Uprights",
        "Slotted bay & visual placard",
        "Standardized slotted racking with crisp physical barcode labels so intake receiving errors (4.8% -> 4.3%) get flagged before storage.",
        { spec: "Clear barcode signage + bin capacity rules across 1,000+ stock-keeping units", failure: "Mis-keyed receiving entries propagate bad balances across downstream orders", gate: "Visual bin verification & weekend changeover validation with ops leads" },
      ],
    ],
    situation: "A central distribution center handles over 1,000 stock-keeping units (SKUs). A picker can fulfill an order smoothly only when the physical item sits in the exact bin recorded inside Enterprise Resource Planning (ERP).",
    problem: "Baseline inventory accuracy stood at 92.4%, inbound manual receiving carried 4.8% data-entry errors, and high-turn items sat along long walking routes (120 minutes per replenishment pallet).",
    action: "I linked Pareto 80/20 velocity mapping (showing 18% of items drove 79% of picks) with rolling daily blind cycle counts across 30 to 40 items before viewing screen totals, built Excel intake and bin-capacity discrepancy checks, and piloted weekend Zone-A slotting changes with supervisors.",
    steps: [
      ["1. Quantify SKU velocity", "Mapped order correlation & Pareto distribution proving 18% of product codes drove 79% of pick volume."],
      ["2. Enforce blind cycle counts", "Audited 30-40 bins daily physically before opening system totals, stripping human confirmation bias out of variance reports."],
      ["3. Reslot & gate intake", "Piloted weekend Zone-A golden-zone re-slotting and deployed Excel intake checks catching capacity/entry errors."],
    ],
    tradeoff: "Re-slotting fast-moving bins could not interrupt weekday customer fulfillment, requiring tight weekend changeover windows and dead-simple visual bin tags rather than heavy route-optimization software.",
    ownership: "I executed daily blind counts, authored the Excel intake/capacity discrepancy checks and performed the Pareto velocity analysis.",
    partnerScope: "Full-time warehouse supervisors approved physical layout changes, led floor rollout and managed operator labor scheduling.",
    provenance: "Resume supports 1,000+ stock-keeping units, >98% accuracy, -15% restock cycle and -10% manual errors; starting rates (92.4%, 4.8%, 120 to 102 minutes) trace to the portfolio and operational brief. The resume also reports 22% less transit.",
    result: "Inventory record accuracy rose from 92.4% to 98.4% (>98%), replenishment cycle fell 15% (120 to 102 minutes per pallet), inbound manual exceptions dropped 10% (4.8% to 4.3%) and internal transit distance fell 22%.",
    next: "I would keep blind cycle audits running on high-velocity bins and block replenishment updates whenever intake checks flag anomalies.",
    equivalent: "Reconcile each front-opening unified pod (FOUP), a box that carries wafers and physical slot position against the manufacturing execution system (MES) before starting the next recipe step.",
    pillars: {
      r2r: "Treat material state integrity as prerequisite to control: verify which lot and wafer position actually ran before updating historical batch averages.",
      fdc: "Apply intake validation checks like gatekeeping ingestion rules, stopping corrupted counts or mislabeled lots before downstream processes consume them.",
      iot: "Defeat confirmation bias via blind physical-to-digital reconciliation, mirroring how event streams validate carrier and chamber identifiers and step timestamp.",
      ops: "Fix visual ground truth and layout friction first: 80/20 Pareto targeting delivered -22% travel without buying costly automation software.",
    },
    glossary: [
      ["Stock-keeping unit (SKU) & blind counting", "A code identifying a distinct product type. Counting physical items before viewing expected totals reduces the temptation to match the screen."],
      ["Golden-zone slotting", "Placing fastest-moving items at ergonomic waist-to-shoulder height along shortest travel paths to cut wasted motion."],
      ["Manufacturing execution system and work in process", "Factory software tracking Work-in-Process wafer carriers step-by-step so no lot enters the wrong chamber."],
    ],
  },
  {
    id: "vindeep",
    name: "Vindeep Expo",
    shortLabel: "Vindeep Expo",
    division: "Multi-Site Fabrication & Statutory Inspection",
    roleTitle: "Supply Chain Analyst",
    period: "September 2023 to May 2024",
    location: "Vapi, Gujarat, India",
    statusTag: "Implemented at 12 sites",
    object: "Inspection pressure gauge",
    headline: "Verify the gauge and isolate the equipment before inspection.",
    thesis: "An inspection result depends on the instrument that produces it. I built a tracker linking gauge calibration and equipment isolation to the inspection schedule. Inspectors and site engineers performed the tests and signed off.",
    narration: "Compare the two gauge faces. A reference gauge is like a known weight used to check a kitchen scale. I built the readiness tracker that tied calibration paperwork and equipment isolation to the inspection schedule. The team recorded 142 completed milestones out of 142 across 12 sites. That count describes milestones. The site inspectors still made the approval decisions. In a wafer factory, I would check calibration and a test wafer before releasing equipment after maintenance.",
    kpis: [
      ["142 of 142", "Scheduled inspection milestones", "Tracked across 12 sites"],
      ["40 to 34 person-hours (-15%)", "Audit preparation workload", "Centralized MS Project & Excel readiness tracker"],
      ["5 -> 4 days (-20%)", "Elapsed turnaround", "Pre-inspection isolation & PDCA cadence"],
    ],
    chart: {
      kind: "bars",
      title: "Calibration readiness & inspection turnaround compression",
      caption: "The résumé reports all milestones complete, 15% less audit preparation time, and 20% more work completed in a given time. The case brief gives the counts and elapsed times shown here.",
      bars: [
        { label: "Statutory milestones (12 sites)", val: "142 / 142 (100%)", pct: 100, tone: "target" },
        { label: "Audit prep hours cut", val: "40 to 34 person-hours (-15%)", pct: 85, basePct: 100, tone: "accent" },
        { label: "Turnaround cycle cut", val: "5 -> 4 days (-20%)", pct: 80, basePct: 100, tone: "delta" },
      ],
    },
    subparts: [
      [
        "Reference_Pressure_Dial",
        "Traceable master reference",
        "Certified primary reference pressure dial proving field inspection instruments measure true vessel pressure prior to statutory witness tests.",
        { spec: "Traceable reference calibration before testing", failure: "An unverified reference can undermine confidence in the measurement", gate: "Check certificate validity alongside the Microsoft Project inspection milestone" },
      ],
      [
        "Instrument_Under_Test",
        "Verified field test gauge",
        "Working Non-Destructive Testing (NDT) pressure/thickness instrument validated prior to dispatch so expired seals never stall site teams.",
        { spec: "Scheduled recalibration interval & expiration alarm threshold", failure: "Inspectors arrive on-site only to discover expired gauge paperwork", gate: "Flag expired paperwork in the readiness tracker before dispatch" },
      ],
      [
        "Portable_Calibration_Test_Stand",
        "Isolation & test manifold",
        "Portable comparator bench and pre-audit vessel isolation checklist applied across 12 industrial fabrication plants.",
        { spec: "Standardized isolation valve & hydrostatic test manifold protocol", failure: "Un-isolated vessels & scattered paper logs cause multi-day schedule slips", gate: "Single-page PDCA readiness checklist required before statutory test start" },
      ],
    ],
    situation: "The inspection program tracked applicable statutory requirements and American Society of Mechanical Engineers (ASME) standards across 12 heavy manufacturing plants. Like weighing goods on a shop scale, a test means nothing if the gauge itself is out of calibration.",
    problem: "Missing non-destructive testing (NDT) calibration records and un-isolated equipment stalled scheduled audits, consuming 40 person-hours of preparation and stretching turnarounds to five business days.",
    action: "I built centralized readiness dashboards in Excel and Microsoft Project linking instrument calibration certificates directly to inspection milestones across 12 facilities, and applied Kaizen and Plan-Do-Check-Act (PDCA) cycles to standardize pre-audit isolation gates.",
    steps: [
      ["1. Consolidate multi-site schedules", "Unified 12 distributed fabrication site compliance trackers into one MS Project and Excel readiness baseline."],
      ["2. Link calibration to milestones", "Tied every American Society of Mechanical Engineers inspection milestone directly to non-destructive testing (NDT) gauge certificate expiry and isolation prerequisites."],
      ["3. Run concise PDCA cadence", "Standardized lightweight 1-page shop-floor logging + 5-Why delay reviews so compliance caught stalls early without crew fatigue."],
    ],
    tradeoff: "Mandatory daily shop-floor logging created initial crew friction, requiring strict simplification into concise one-page readiness gates so compliance acted as early-warning telemetry rather than red tape.",
    ownership: "I designed and maintained the Excel/MS Project tracker, milestone calibration links, and PDCA pre-audit checklist.",
    partnerScope: "Certified inspectors and site engineers performed physical non-destructive tests and statutory approvals; plant heads owned execution credit, staffing and budgets.",
    provenance: "Resume reports 100% adherence, -15% audit prep, +20% efficiency; 142 milestones across 12 plants and 40->34 hrs / 5->4 business days reflect case brief.",
    result: "The inspection tracker recorded completion of all 142 scheduled milestones. Audit preparation dropped 15% (40 to 34 person-hours) and turnaround elapsed time fell 20% (5 to 4 business days; resume separately reports 20% throughput gain).",
    next: "I would enforce digital readiness interlocks so work cannot start until active instrument calibration certificates pass verification.",
    equivalent: "After preventive maintenance (PM), keep a wafer chamber held until sensor calibration certificates and qualification monitor wafers pass verification.",
    pillars: {
      r2r: "Never adjust future wafer recipes from an uncalibrated gauge; tie measurement confidence directly to verified reference checks and repeatability studies.",
      fdc: "Require passing post-maintenance qualification baselines before re-arming or releasing production chambers after hardware intervention.",
      iot: "Attach calibration validity timestamps and maintenance status tags directly inside sensor event schemas so stale tools trigger automatic holds.",
      ops: "Convert compliance into live operational telemetry: lightweight digital readiness checks protect schedule adherence across distributed assets.",
    },
    glossary: [
      ["Inspection standards and non-destructive testing", "American Society of Mechanical Engineers safety checks verifying vessel integrity without cutting metal open."],
      ["Gauge calibration certificate", "Time-bounded proof comparing an instrument against a master weight or pressure reference before signing off results."],
      ["Plan-Do-Check-Act (PDCA) & Kaizen", "Iterative continuous-improvement cycle: plan a checklist fix, test on one audit, verify delay drop and standardize."],
    ],
  },
  {
    id: "larsen",
    name: "Larsen & Toubro",
    shortLabel: "Larsen & Toubro",
    division: "Heavy Engineering Division · Defense Manufacturing",
    roleTitle: "Project Management Intern",
    period: "December 2022 to May 2023",
    location: "Surat, Gujarat, India",
    statusTag: "Working prototype",
    object: "Magnetic weld crawler",
    headline: "Find more weld flaws before sending parts for X-ray inspection.",
    thesis: "Light can measure the shape of a weld, and circulating electrical currents can help reveal flaws near its surface. I helped coordinate both sensors on a prototype and built the projected equipment-cost comparison.",
    narration: "Show the optical carriage, then the probe head. The laser measures the shape you can see. The probe senses changes in small electrical currents near the metal surface, like a second check that can reveal what a smooth finish hides. I coordinated the teams and built the cost comparison. In the project comparison, early detection rose from 72 percent to 87 percent of known defects. The portfolio seam band is a tolerance for the plotted comparison. In a wafer factory, I would compare early sensor flags against later inspection results before trusting them to stop production.",
    kpis: [
      ["72% to 87%", "Share of known defects detected early", "15 more catches per 100 defects in the case comparison"],
      ["±0.05 millimeters", "Seam-profile comparison band", "About half the thickness of a sheet of paper on either side of the target"],
      ["$20,800 -> $18,500", "Modular build CapEx model", "-11% projected equipment cost (-10% resume)"],
    ],
    chart: {
      kind: "bars",
      title: "Inline pass-1 defect sensitivity vs. projected unit CapEx",
      caption: "The résumé reports 20% better detection reliability and 10% lower projected cost. The case brief gives the plotted share of known flaws found and the cost estimates.",
      bars: [
        { label: "Early surface flaw catch", val: "72% -> 87% (+20.8% rel)", pct: 87, basePct: 72, tone: "target" },
        { label: "Modular vs imported CapEx", val: "$18,500 vs $20,800 (-11%)", pct: 89, basePct: 100, tone: "delta" },
      ],
    },
    subparts: [
      [
        "Crawler_Eddy_Current_Probe",
        "Eddy-current sensor head",
        "Electromagnetic differential coil shoe inducing shallow eddy currents inside pipe metal to flag tight sub-surface flaws missed by cameras.",
        { spec: "Differential inductive coil beneath shielded wear shoe", failure: "Visual illumination misses hairline subsurface fatigue cracks along weld toe", gate: "Align the probe signal and the optical reading to the same place along the weld" },
      ],
      [
        "Crawler_Optical_Carriage",
        "Dual-rail laser carriage",
        "Ballscrew linear bridge sweeping a laser displacement profiler across the weld crown to map seam geometry and sync with arc current.",
        { spec: "Portfolio seam-profile comparison band of plus or minus 0.05 millimeters, with shielding and vibration damping", failure: "Intense weld arc heat, spatter and vibration blind unprotected optical cameras", gate: "Custom mechanical shielding + vibration isolation mounted around optical path" },
      ],
      [
        "Crawler_Magnetic_Drive_Chassis",
        "Anodized magnetic chassis",
        "Encoder-driven magnetic traction carriage holding constant standoff across heavy curved pressure vessels, housing onboard DAQ acquisition.",
        { spec: "6-wheel magnetic traction + Agile sprint-tracked DAQ pod", failure: "Wheel slip or variable standoff corrupts pixel-to-millimeter seam coordinates", gate: "Cross-check wheel encoder ticks against Python with the Open Source Computer Vision Library frame acquisition stream" },
      ],
    ],
    situation: "Industrial pressure pipes rely on continuous welds. A crack beneath a smooth bead can escape visual checks and tie up costly radiographic X-ray testing bunkers late in fabrication.",
    problem: "Manual visual inspection caught 72% of comparable surface defects, letting flaws reach late radiography queues, while imported robotic crawlers carried a $20,800 price tag.",
    action: "I coordinated mechanical (SolidWorks fixtures with thermal shielding and vibration isolation), electrical and Python workstreams for a working two-axis robotic inspection crawler pairing a +/-0.05 millimeter laser displacement scanner with an eddy-current probe via Open Source Computer Vision Library (OpenCV) data acquisition (DAQ), and built an Excel cost-benefit and capital expenditure (CapEx) sensitivity model.",
    steps: [
      ["1. Coordinate multi-discipline sprints", "Managed Agile integration linking mechanical SolidWorks fixture shields, electrical drive wiring, and optical/DAQ telemetry."],
      ["2. Fuse optical + eddy signals", "I helped match the laser view of the seam to readings from the electrical probe at the same position, like lining up two photos of one crack."],
      ["3. Model modular vs imported CapEx", "Authored Excel sensitivity & supplier comparison tables evaluating $18,500 vs $20,800."],
    ],
    tradeoff: "Deploying inline optical sensors right next to active heavy welds required custom thermal shielding and vibration damping; physical mounting stability proved just as decisive as computer vision accuracy.",
    ownership: "I coordinated Agile cross-functional sprints, supported Python sensor integration and personally authored the Excel cost/sensitivity model.",
    partnerScope: "Mechanical, electrical and defense welding leads fabricated specialized chassis assemblies and ran downstream radiographic verification.",
    provenance: "Resume reports working prototype (+20% detection/reliability, -10% projected cost); 72%->87%, +/-0.05 millimeter, and $18,500/$20,800 sensitivity figures trace to portfolio & brief.",
    result: "Early surface-defect sensitivity rose from 72% to 87% (15 percentage points, ~20.8% relative gain; ~20% on resume). My Excel model compared a $18,500 modular build against $20,800 imported units (about 11% lower projected capital expenditure, summarized as about 10% on my resume).",
    next: "I would calibrate alarm thresholds continuously against verified downstream X-ray outcomes, tracking both misses and false stops.",
    equivalent: "Combine inline wafer sensor signals to flag suspect chambers immediately rather than waiting hours for lagging offline metrology or electrical tests.",
    pillars: {
      r2r: "Use sensitivity modeling across capital and cycle-time assumptions to verify whether tighter inline inspection pays back before deploying fleet-wide.",
      fdc: "Fuse complementary physical sensors (optical geometry plus electromagnetic signature) rather than relying on one noisy visual dial to catch subtle defects.",
      iot: "Turn raw high-frequency robotic data acquisition (DAQ) streams inside Python/OpenCV into aligned defect features mapped cleanly to seam position.",
      ops: "Catch escapes on pass one before stacking multi-hour downstream rework; evaluate modular tooling CapEx sensitivity explicitly before purchasing.",
    },
    glossary: [
      ["Eddy-current probe", "Measures changes in tiny circular electrical currents inside metal caused by hidden cracks beneath a smooth top coat."],
      ["Data acquisition and the Open Source Computer Vision Library", "Real-time software capture converting raw laser and probe signals into clean digital pass/flag traces."],
      ["Capital expenditure (CapEx)", "Upfront equipment purchase cost weighed against avoided rework and downstream inspection bottlenecks."],
    ],
  },
  {
    id: "banco",
    name: "Banco Products",
    shortLabel: "Banco Products",
    division: "Automotive Heat Exchangers · Controlled Atmosphere Brazing",
    roleTitle: "Quality and Operations Intern",
    period: "May to July 2022",
    location: "Vadodara, Gujarat, India",
    statusTag: "Implemented process change",
    object: "Brazing fixture",
    headline: "Keep radiator tubes upright before the furnace seals the joints.",
    thesis: "Molten filler must flow around the radiator tube to make a seal. I specified guide pins that keep the tube upright and preserve the gap through which the filler flows.",
    narration: "Isolate the guide pins. Like holding a pipe square while solder flows around it, the pins keep the gap around the tube even. The target gap in the case notes is a tenth of a millimeter, roughly the thickness of a sheet of paper. The extra setup took about 15 seconds. The case comparison reports rejects falling from 4.8 percent to 4.2 percent of units. The resume gives a separate 12 percent reduction in scrap cost. In a wafer factory, I would check that the wafer is seated correctly before heating makes a placement error expensive.",
    kpis: [
      ["4.8% to 4.2%", "Share of units rejected", "Resume reports a separate 12% cut in scrap cost"],
      ["288 (8 × 6 × 6)", "Severity × frequency × difficulty of detection", "Keep a paper-thin gap of 0.1 millimeter for filler metal"],
      ["15 extra seconds", "Setup time per load", "Added time before heating to reduce downstream rejects"],
    ],
    chart: {
      kind: "bars",
      title: "Brazing rejects as a share of units",
      caption: "The résumé reports 12% lower defect scrap cost and more than 10 bottlenecks addressed. The chart shows the separate share of units rejected in the case brief.",
      bars: [
        { label: "Brazing reject rate cut", val: "4.8% -> 4.2% (-12.5% rel)", pct: 87.5, basePct: 100, tone: "target" },
      ],
    },
    subparts: [
      [
        "Banco_Alignment_Fixture",
        "Stainless-steel guide pins",
        "The raised shoulder on each stainless-steel pin helps locate the tube before loading. Keeping the tube upright leaves room for molten filler to flow around it.",
        { spec: "Illustrative shouldered pins. The case notes report about 15 extra seconds per load to clamp the fixture.", failure: "Unsupported tubes tilt during conveyor transit, pinching capillary channel shut", gate: "Try the fit before the carrier enters the furnace. A tube that sits crooked should fail the seating check." },
      ],
      [
        "Banco_Radiator_Core",
        "Tubes and header plate",
        "Flat coolant tube and stamped header assembly where molten filler can spread around the joint if the gap, heat and surface condition are suitable.",
        { spec: "Target filler clearance of 0.1 millimeter, close to a sheet of paper, in a nitrogen furnace at about 600 degrees Celsius", failure: "An uneven gap can prevent filler from spreading around the joint and leave a hidden leak", gate: "Dimensional pin centering paired with Statistical Process Control bead checks" },
      ],
      [
        "Furnace_Brazing_Carrier",
        "Vented furnace carrier",
        "High-temp vented furnace platen with ceramic baffles standardizing heat-zone transfer across neighboring tube joints.",
        { spec: "5S standardized ceramic heat baffle shielding", failure: "Unshielded edge joints overheat or chill below liquidus filler flow window", gate: "Standard Operating Procedures (SOPs) lock shielding placement before run" },
      ],
    ],
    situation: "A car radiator carries coolant through thin aluminum tubes entering metal header plates. In a continuous 600 degrees Celsius nitrogen furnace, filler metal melts and flows into each ring joint like solder sealing a pipe.",
    problem: "Hand-loaded tilted tubes disturbed the 0.1 millimeter capillary gap (a hair-thin space drawing molten alloy cleanly around the joint), while uneven thermal shielding left leaks that forced permanent scrap across 10+ line bottlenecks.",
    action: "I conducted line audits using Fishbone (Ishikawa) Root Cause Analysis (RCA), Statistical Process Control (SPC) tracking, Lean workflows and Failure Modes and Effects Analysis (FMEA). I scored severity (8), occurrence (6) and detection difficulty (6) to reach a Risk Priority Number (RPN) of 288, specified poka-yoke (mistake-proofing) guide pins, drafted visual operator standard operating procedures (SOPs) and standardized 5S thermal shielding.",
    steps: [
      ["1. Trace chronic defects to physics", "I used a cause-and-effect diagram and process charts to distinguish uneven heating from a tilted tube that closed the gap for molten filler."],
      ["2. Rank failure risk quantitatively", "I multiplied severity (8), frequency (6) and difficulty of detection (6). The risk score of 288 made tube alignment the first check before heating."],
      ["3. Mistake-proof with poka-yoke + 5S", "Specified shouldered stainless alignment guide pins and visual shielding instructions to reduce furnace scrap."],
    ],
    tradeoff: "Pre-furnace fixture clamping added about +15 seconds per load cycle, an intentional upstream time investment to prevent multi-minute post-braze grinding, rework and irreversible furnace scrap.",
    ownership: "I led the bottleneck line audit, ranked failure modes by risk, specified the mechanical guide pins and wrote illustrated steps for operators.",
    partnerScope: "Production supervisors managed rollout. The quality assurance team owned formal certification.",
    provenance: "My résumé reports over 10 bottlenecks and a 12% reduction in defect cost. The case notes give the gap, the risk score of 288, the extra 15 seconds per load and the change from 4.8% to 4.2% rejected.",
    result: "The guide pins were designed to prevent tilted loading. The case records a reject-rate change from 4.8% to 4.2% of units (0.6 percentage points or 12.5% fewer rejects relative to baseline; resume separately summarizes 12% line defect scrap cost reduction).",
    next: "I would trend temperatures by furnace zone alongside fixture alignment checks over multiple shifts.",
    equivalent: "A wafer needs repeatable centering and uniform heating. Pair physical wafer seating checks with multi-zone chamber temperature monitoring before irreversible thermal steps.",
    pillars: {
      r2r: "Reduce chronic edge-to-center variation by separating mechanical setup alignment from oven heat-zone bias before tuning process recipes.",
      fdc: "Lower failure occurrence via upstream mechanical interlocks (poka-yoke) so mispositioned parts never reach an irreversible 600 degrees Celsius thermal step.",
      iot: "Couple fixture checks with zone-by-zone thermal logging so sensor traces verify whether heat variation follows a physical chamber location or loaded part.",
      ops: "Never try to inspect quality in after an irreversible furnace step: trading +15s upfront clamping delivered -12% scrap cost reduction.",
    },
    glossary: [
      ["0.1 millimeter capillary gap", "Roughly one human hair width; narrow enough that surface tension helps the molten filler wet and spread around the tube rim when the surfaces are clean and hot enough."],
      ["Failure modes and effects analysis and risk priority number", "Risk table multiplying severity (8), occurrence (6) and detection difficulty (6) to prioritize the 288 top risk."],
      ["Poka-yoke & 5S", "Mechanical mistake-proofing pins plus Sort, Set in order, Shine, Standardize, Sustain workplace fixture discipline."],
    ],
  },
];

export const educationAndSkills = [
  { label: "Master of Science in Engineering Management (University of Southern California, January 2025 to December 2026)", detail: "Global Operations Management (queue bottlenecks & throughput), Decision & Risk Analysis (false hold vs. escape cost tradeoffs) and Spreadsheet Modeling (explicit constraints & sensitivity)." },
  { label: "Bachelor of Technology in Mechanical Engineering (Pandit Deendayal Petroleum University, August 2019 to May 2023)", detail: "Manufacturing Processes (plasma/thermal tools), Mechanics of Materials (film stress & bow), Total Quality Management (control charts, failure analysis and structured problem solving) and Optimization Techniques." },
  { label: "Process control and analysis tools", detail: "I use Python and Structured Query Language to group sensor data by wafer, statistical tools to spot drift, and Excel Solver to compare settings under constraints. Run-to-run control means using what we measured in one run to inform the next, like adjusting the oven after checking the first batch." },
];

export const excursions = [
  {
    id: "EXC-001",
    tool: "ETCH-01 CHB",
    fault: "Radio-frequency match capacitor arc",
    part: "RF_Match_Network",
    parts: ["RF_Match_Network"],
    recall: "100.0% (25/25)",
    fpr: "2.62%",
    drivers: "Peak reflected power (15.2 typical spreads), average forward power (6.6 typical spreads)",
    sqlGrain: "MAX(rf_reflected_power)",
    summary: "Short electrical arcs inside the matching capacitor spike reflected power. A wafer-wide mean can hide quick spikes, so keep the largest reflected-power reading for each wafer.",
  },
  {
    id: "EXC-002",
    tool: "PECVD-01 CHA",
    fault: "Throttle valve servo hunting",
    part: "Pendulum_Throttle_Valve",
    parts: ["Pendulum_Throttle_Valve"],
    recall: "100.0% (25/25)",
    fpr: "2.67%",
    drivers: "Average throttle angle (42.2 typical spreads), pressure range (29.7 typical spreads)",
    sqlGrain: "MAX(chamber_pressure) - MIN(chamber_pressure)",
    summary: "A sticking pendulum blade makes pressure swing above and below target. Those swings can cancel in the average, so keep the gap between the highest and lowest readings.",
  },
  {
    id: "EXC-003",
    tool: "ETCH-02 CHB",
    fault: "Chlorine mass flow controller drift",
    part: "Cl2_MFC_Valve",
    parts: ["Cl2_MFC_Valve", "Pendulum_Throttle_Valve"],
    recall: "97.0% cumulative sum / 87.0% principal component analysis",
    fpr: "0.00% cumulative sum / 2.31% principal component analysis",
    drivers: "Gas flow (16.2 typical spreads), throttle angle (6.3 typical spreads)",
    sqlGrain: "AVG(process_gas_flow)",
    summary: "The cumulative sum alarm fires on affected wafer 7. The modeled hold uses the weighted-average or multivariate alarm, so the chamber stops on wafer 8, leaving 192 of 200 wafers protected.",
  },
  {
    id: "EXC-004",
    tool: "PECVD-01 CHB",
    fault: "Helium seal leak below the electrostatic chuck",
    part: "ESC_Helium_Chuck",
    parts: ["ESC_Helium_Chuck"],
    recall: "100.0% (25/25)",
    fpr: "1.75%",
    drivers: "Average wafer-holder temperature (127.6 typical spreads), average helium flow (109.2 typical spreads)",
    sqlGrain: "AVG(esc_temperature) & AVG(backside_he_flow)",
    summary: "Helium helps cool the wafer from below. A leaking seal changes helium flow and raises the temperature of the wafer holder, which makes even processing harder.",
  },
];

export const fmeaRisks = [
  {
    mode: "High center-to-edge non-uniformity (> 3.15%)",
    baseRpn: 240,
    optRpn: 32,
    reduction: "-86.7%",
    control: `Use ${goldenRecipe.power.toFixed(0)} watts of radio-frequency power, ${goldenRecipe.pressure.toFixed(2)} Torr of pressure, and a ${goldenRecipe.spacing.toFixed(1)} thousandths-of-an-inch gap. Simulated unevenness variance fell 16.0%.`,
  },
  {
    mode: "Out-of-window film stress (-150 to -50 MPa)",
    baseRpn: 270,
    optRpn: 54,
    reduction: "-80.0%",
    control: `Balance power and platen temperature for a predicted film stress of ${predictRecipe(goldenRecipe).stress.toFixed(1)} megapascals. The negative sign means compression.`,
  },
  {
    mode: "Refractive index drift (1.455 to 1.465)",
    baseRpn: 210,
    optRpn: 28,
    reduction: "-86.7%",
    control: `Set the silane-to-nitrous-oxide flow ratio to ${goldenRecipe.gas.toFixed(3)} and monitor the optical reading. The model predicts a refractive index of ${predictRecipe(goldenRecipe).index.toFixed(4)}.`,
  },
  {
    mode: "Gas-phase condensation / particle flaking",
    baseRpn: 288,
    optRpn: 48,
    reduction: "-83.3%",
    control: `The risk plan proposes a clean purge and a pressure reduction from ${baselineRecipe.pressure.toFixed(2)} to ${goldenRecipe.pressure.toFixed(2)} Torr.`,
  },
];
