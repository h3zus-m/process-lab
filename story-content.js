import { evidenceLinks, roles } from './models.js';
import { filmCases } from './film-content.js';

export const stageNames = ['Situation', 'Task', 'Action', 'Result', 'Keep it working'];

const figure = (station, filename, folder, title, explanation) => ({
  src: './figures/'+filename, title, explanation,
  source: evidenceLinks[station]+'/blob/main/'+folder+'/'+filename,
});

export const projectFigures = {
  etch: [
    figure('etch','spc_control_charts.png','simulator/plots','Simulated flow vs. its stable range','Follow the chlorine flow from left to right. Dashed limits describe how the healthy process normally behaves. They are alarm limits, separate from product specifications.'),
    figure('etch','ewma_microdrift_comparison.png','simulator/plots','Small drift adds up','This separate small-drift example shows how the moving average gives newer readings more weight. Like noticing a room gradually warming, it can react before a single large jump.'),
    figure('etch','containment_scrap_reduction.png','simulator/plots','Acting earlier reduced simulated loss','The containment comparison uses the same simulated fault. The chamber hold at affected wafer 8 protected 192 of the 200 wafers at risk under the model assumptions.'),
    figure('etch','secom_smart_fdc_results.png','plots','A separate test on public factory data','The blue curve and colored cutoff dots combine five test groups. The dashed orange curve uses later records only. At a cutoff of 0.45, two of 463 later passes were flagged and all 26 failures were missed. The red cross mixes time periods and is exploratory.'),
  ],
  deposition: [
    figure('deposition','anova_pareto_effects.png','plots','Power and pressure shaped the film','The leading bars show the largest estimated effects on how evenly the film coats one wafer. The left panel ranks effects on thickness unevenness. The right panel shows the gas ratio had the largest estimated effect on the optical reading.'),
    figure('deposition','response_surface_contour.png','plots','A flatter operating region tolerates noise','Read the contours like a map. Crowded lines mean a small setting change can alter the coating sharply. The flatter region is less sensitive to ordinary machine variation.'),
    figure('deposition','fmea_rpn_reduction.png','plots','Rank failure risks before release','The worksheet multiplies ratings for severity, frequency and difficulty of detection. Lower scores mean fewer points on this worksheet. The scores do not measure actual field failures.'),
    figure('deposition','process_yield_distribution.png','plots','Same disturbance, different recipe','Both recipes faced the same simulated disturbances. The proposed recipe narrowed the spread of thickness unevenness. Yield counts wafers passing all four checks together, not just the thickness check.'),
  ],
};

const shot = (part, point, title, text, spread, yaw, chart, value) =>
  ({part, point, title, text, spread, yaw, chart, value});

const projects = {
  etch: {
    title: 'Stop a drifting plasma etch chamber',
    context: 'Simulated chamber fault',
    frames: [
      shot('Cl2_MFC_Valve','Chlorine flow controller','The chlorine flow starts to drift','Etching uses reactive gas to remove material. Like a tap that slowly opens on its own, the simulated chlorine valve fed extra gas over successive wafers. The exhaust could still keep pressure near target, even while gas flow changed.',.08,.20,0,0),
      shot('Pendulum_Throttle_Valve','Exhaust throttle','Separate a flow fault from normal scatter','The task was to catch a sustained change before exposing the rest of the run. Check the gas feed and exhaust together. Pressure alone can look stable because the exhaust adjusts to compensate.',.28,-.25,0,2),
      shot('Cl2_MFC_Valve','Drifting gas feed','Compare alarm rules on the same wafers','I replayed the same fault through three kinds of alarm. One watches each wafer by itself. Two remember small changes across wafers, like keeping a running total of repeated overcharges. The hold demonstration used the moving-average or combined-sensor alarm.',.38,.28,1,8),
      shot('Wafer_300mm','Wafers still at risk','Hold the chamber at affected wafer eight','The simulated hold protected 192 of 200 wafers at risk. At the assumed US$2,300 per wafer, that is $441,600 in modeled scrap avoided before false-hold costs. The public-data alarm is shown separately because its later test missed all 26 observed failures.',.56,-.25,2,8),
    ],
  },
  deposition: {
    title: 'Find a coating recipe with room for variation',
    context: 'Simulated thin-film recipe study',
    frames: [
      shot('Wafer_Film','Thickness across the wafer','A glass-like coating can grow unevenly','A coating needs to cover the center and edge evenly, like spray paint across a panel. Power and gas pressure change how particles deposit. The surface shape in this animation exaggerates unevenness so it is visible.',.22,.18,0,0),
      shot('Gas_Mixing_Manifold_SiH4_N2O','Gas mixing manifold','Meet four requirements together','I needed an even film that grew quickly enough, stayed within its internal stress limits, and had the right optical response. Stress describes how hard the film pulls or squeezes per area. The optical reading compares how fast light moves through the film and through a vacuum.',.34,-.28,2,0),
      shot('Showerhead_Electrode_Gap','Electrode above the wafer','Move into a flatter operating region','I fitted results from 32 simulated setting combinations and searched for a less sensitive recipe inside the four limits. A flatter region is like a gently sloped road: a small steering or setting error changes the outcome less.',.58,.20,1,.5),
      shot('Wafer_Film','Coated wafer','Compare both recipes under the same noise','In the 20,000-wafer simulation for each recipe, about 93.66% of baseline wafers and 99.64% of proposed-recipe wafers passed all four checks. The same set of random disturbances was used for both. Production release would still require physical confirmation runs.',.37,-.26,3,1),
    ],
  },
};

const experience = {
  generac: [
    shot('Diecast_Inverter_Enclosure','Sealed inverter housing','Supplier quotes can follow the wrong revision','The housing, seals and electronics must match the approved design. It is like ordering an appliance part with an old manual. A quote can look valid even when the specified revision has changed.',.12,.22),
    shot('Inverter_Circuit_Carrier','Circuit-board assembly','Compare equivalent parts before release','My task was to reconcile quotes for the same approved part and compare prices at matching annual volumes. A cheaper quote is useful only if the replacement can be qualified.',.50,-.22),
    shot('Inverter_Circuit_Carrier','Board and copper coils','Match the drawing, quote and qualification record','I compared supplier quote details and engineering revisions. Engineering and reliability teams retained approval responsibility. In a wafer factory, I would similarly compare the approved recipe revision against the one loaded in the tool.',.70,.24),
    shot('Inverter_Gasketed_Lid','Cover and perimeter seal','The annual opportunity remains conditional','Across the 20 parts in the detailed comparison, current quotes totaled US$4.472 million and target quotes US$3.224 million per year. The difference is a US$1.248 million opportunity. Qualification is pending.',.44,-.20),
  ],
  usc: [
    shot('Warehouse_Count_Bin','Bin count location','The screen can disagree with the shelf','If a computer says there are five items and the bin holds three, a picker plans around two items that are missing. The physical count is the starting point for deciding which record to correct.',.14,.20),
    shot('Warehouse_Count_Bin','Physical inventory bin','Find the mismatch before replenishment','The task was to check the shelf independently and find which item types generated the most trips. Counting before looking at the screen helps avoid counting what you expect to see.',.34,-.22),
    shot('Warehouse_Stock_Bin','Frequently used storage bin','Count first and reassign busy shelves','I ran blind counts, built a receiving check in Excel, and worked with supervisors on shelf moves. In the case comparison, 18% of item types generated 79% of picks. Those are different totals, like the share of grocery products carried and the share actually bought.',.55,.24),
    shot('Pick_Face_Shelf_and_Uprights','Picking rack','Improve the record and shorten the walk','The case comparison reports record accuracy rising from 92.4% to 98.4%. The resume reports 22% less internal travel distance. In a wafer factory I would check the carrier and slot positions before releasing material.',.26,-.25),
  ],
  vindeep: [
    shot('Instrument_Under_Test','Field pressure gauge','An unverified gauge weakens the result','A pressure gauge estimates how hard fluid pushes on a surface. Like a kitchen scale that has drifted, it can give a believable number even when it is wrong.',.18,.18),
    shot('Reference_Pressure_Dial','Reference gauge','Verify measurement readiness before inspection','The task was to link valid calibration and equipment isolation to the inspection plan. Think of checking the kitchen scale against a known weight before measuring ingredients.',.33,-.28),
    shot('Instrument_Under_Test','Field gauge needle','Build the readiness tracker','I linked calibration paperwork and isolation checks to the inspection schedule. Inspectors and site engineers performed the tests and kept sign-off responsibility. The illustrated needle approaches the reference position to show what a gauge check compares.',.17,-.32),
    shot('Reference_Pressure_Dial','Calibration reference','Track completion without overstating authority','The case reports 142 completed milestones out of 142 across 12 sites. That counts planned milestones. In a wafer factory I would confirm the instrument and a test wafer before a tool returns after maintenance.',.34,-.22),
  ],
  larsen: [
    shot('Crawler_Optical_Carriage','Optical measurement carriage','A smooth weld can hide a flaw','A visible surface check can miss a crack near the surface. It is like looking at paint on a wall: the outside can look smooth while something underneath needs a second check.',.10,.32),
    shot('Crawler_Magnetic_Drive_Chassis','Crawler drive chassis','Keep measurements aligned along the seam','The task was to collect a shape reading and a second flaw-sensitive signal at the same weld location. Wheel motion matters because an incorrect location pairs data from two different spots.',.23,-.30),
    shot('Crawler_Eddy_Current_Probe','Near-surface flaw probe','Combine two independent physical cues','Laser light measures the surface shape. The probe senses changes in small electric currents near the metal surface. I coordinated the teams and built the projected equipment-cost comparison.',.40,.25),
    shot('Crawler_Optical_Carriage','Inspection prototype','Catch more known flaws earlier in the case','The case comparison reports early detection rising from 72% to 87% of known flaws. The equipment-cost comparison was a projection. In a wafer factory, I would confirm early sensor flags against later inspection results.',.52,-.24),
  ],
  banco: [
    shot('Banco_Radiator_Core','Tube-to-header joints','A tilted tube can leave a hidden leak','Molten filler has to flow around the tube to make a seal, much like solder around a small pipe. Tilt changes the gap, so the filler may leave part of the joint open.',.14,.22),
    shot('Banco_Alignment_Fixture','Seating and guide pins','Keep the tube upright through loading','The task was to hold the tube at the intended position before the furnace. The case target clearance was one tenth of a millimeter, about the thickness of a sheet of paper. The illustration enlarges clearances for visibility.',.31,-.22),
    shot('Banco_Alignment_Fixture','Stainless-steel guide pins','Use a physical check at the point of failure','I specified guide pins that make crooked seating harder. The extra clamping took about 15 seconds per load according to the case notes. Check proper seating while it is still possible to correct it.',.62,.26),
    shot('Furnace_Brazing_Carrier','Furnace carrier','Reduce rejects before heating makes rework costly','The case reports rejects changing from 4.8% to 4.2% of units. The resume gives a separate 12% reduction in scrap cost. In a wafer factory, verify wafer seating before heat makes a placement error expensive.',.48,-.24),
  ],
};


const controls = {
  generac: [
    ['Drawing revision changes','Quote still names the earlier part','Mismatch reaches the purchase order'],
    ['Match the approved drawing','Compare quotes at the same volume','Route replacement for qualification'],
    ['Compare drawing and quote','Flag the revision discrepancy','Leave approval with engineering'],
  ],
  usc: [
    ['Shelf stock changes','The record stays the same','Picker visits the wrong bin'],
    ['Count before opening the record','Check where picking trips concentrate','Plan which products move closer'],
    ['Run the physical count','Check receiving entries in Excel','Review shelf changes with supervisors'],
  ],
  vindeep: [
    ['Field instrument drifts','Display still looks plausible','Inspection may use an unreliable reading'],
    ['Compare the gauge to a reference','Check calibration status','Confirm equipment isolation'],
    ['Link certificates to the schedule','Flag a missing readiness check','Leave sign-off with site inspectors'],
  ],
  larsen: [
    ['Weld surface looks smooth','A shallow flaw may be hidden','Visual check misses the cue'],
    ['Record the surface shape','Read the second sensor at the same spot','Compare both signals to inspection evidence'],
    ['Map the surface with laser light','Sense changes in currents near the surface','Align both signals by position'],
  ],
  banco: [
    ['Tube tilts during loading','Filler gap narrows on one side','Joint may leak after heating'],
    ['Check the tube position','Preserve the gap around the joint','Correct placement before heating'],
    ['Seat the tube in the fixture','Locate it against the guide pins','Check its position before furnace entry'],
  ],
};

const followThrough = {
  etch: {
    before: 'Chlorine drift can accumulate while pressure still looks normal.',
    after: 'A simulated hold at affected wafer 8 protected 192 of 200 wafers at risk.',
    clip: shot('Cl2_MFC_Valve','Flow controller after service','Reset the detector after a verified repair','I would check the repaired flow controller against a trusted reading and run confirmation wafers. Reset the detector history only after the process settles. Then watch false holds and missed faults separately, like checking both unnecessary smoke alarms and alarms that fail to sound.',.25,.20,2,0),
    checks: ['After service | Check flow and run confirmation wafers','Before release | Verify the healthy baseline','During production | Review missed faults and false holds'],
  },
  deposition: {
    before: '93.66% of baseline wafers passed all four checks in the simulation.',
    after: '99.64% passed with the proposed recipe under the same simulated noise.',
    clip: shot('Wafer_Film','Film qualification wafer','Confirm all four limits on real wafers','I would run qualification wafers on the original chamber and then a matched chamber. Track thickness evenness, growth speed, film stress and the optical reading together. Think of testing a recipe in a second oven before assuming the same temperature setting gives the same result.',.31,.15,3,1),
    checks: ['Before release | Confirm all four checks on test wafers','On the second chamber | Check that the result transfers','After service | Verify film behavior again'],
  },
  generac: {
    before: 'A quote could name a part from an outdated drawing.',
    after: 'The comparison found a US$1.248 million annual opportunity, pending qualification.',
    clip: shot('Inverter_Circuit_Carrier','Revision-controlled assembly','Keep quote, drawing and approval aligned','I would attach the drawing revision and qualification status to each approved part. When a supplier or revision changes, check the quote again before ordering. Track unresolved mismatches separately from qualified savings, like keeping an estimate separate from a paid invoice.',.45,.12),
    checks: ['At a revision change | Compare the quote and drawing','Before ordering | Require engineering approval','On review | Track qualified savings and open mismatches separately'],
  },
  usc: {
    before: 'The case reported 92.4% agreement between the system and physical counts.',
    after: 'The case reported 98.4% agreement after the inventory work.',
    clip: shot('Warehouse_Count_Bin','Blind-count bin','Keep stock records and shelf locations in sync','I would repeat blind counts for frequently picked items and compare those counts with the record. If a mismatch repeats, trace it back to receiving or picking before moving the bin again. Review travel distance alongside accuracy so a shorter walk does not hide a worse stock record.',.30,-.15),
    checks: ['During regular counts | Record shelf quantities before viewing the system','On a repeat mismatch | Trace receiving and picking records','After a shelf move | Recheck record accuracy and travel distance'],
  },
  vindeep: {
    before: 'Inspection planning needed an explicit check for calibration and isolation.',
    after: 'The tracker recorded 142 completed inspection milestones across 12 sites.',
    clip: shot('Reference_Pressure_Dial','Calibration reference','Keep the inspection record current','I would review upcoming calibration dates and verify isolation before dispatch. Flag missing evidence in the tracker and leave release to the authorized inspector. After instrument service, compare the gauge with its reference again, like checking a scale after it has been moved.',.32,.18),
    checks: ['Before dispatch | Check calibration dates and isolation','When evidence is missing | Escalate to the inspector','After instrument service | Repeat the reference comparison'],
  },
  larsen: {
    before: 'The case comparison reported 72% of known flaws detected early.',
    after: 'The case comparison reported 87% detected early with the prototype.',
    clip: shot('Crawler_Eddy_Current_Probe','Near-surface flaw probe','Check the probe against known examples','I would confirm that both sensors still point to the same place on the seam and retest on examples with known flaws after a repair or fixture move. Compare early flags with later inspection outcomes. Count both missed defects and unnecessary flags before changing the decision rule.',.41,.20),
    checks: ['After a fixture move | Check the sensors agree on location','Before release | Scan examples with known flaws','During review | Compare missed defects and unnecessary flags'],
  },
  banco: {
    before: 'The case reported rejects on 4.8% of units.',
    after: 'The case reported rejects on 4.2% of units after the alignment work.',
    clip: shot('Banco_Alignment_Fixture','Guide pins at the seating check','Check the fixture before the furnace','I would check pin wear and tube seating at the start of a run and after a fixture change. If a tube will not seat correctly, fix the setup before heating. Track reject rate and clamping time together so speed improvements do not give back the quality gain.',.36,.16),
    checks: ['At setup | Inspect pin wear and verify seating','If a tube sits crooked | Correct the fixture before heating','Over time | Track rejects and seconds spent clamping'],
  },
};

const bancoSeating = [
  {part:'Banco_Radiator_Core', pivot:'Banco_Tube_Pivot', tilt:[.117,0], timing:[.26,.60]},
  {part:'Banco_Alignment_Fixture', slideY:[.29,0], timing:[0,.62]},
  {part:'Banco_Radiator_Core', pivot:'Banco_Tube_Pivot', slideX:[-.16,0], timing:[.66,.95]},
];
const bancoJoint = {frameTarget:'Banco_Joint_View', frameSpan:1.65, marker:'Banco_Joint_View'};
const holdMotion = (motion, index) => Array.isArray(motion)
  ? motion.map(item => holdMotion(item,index))
  : Object.fromEntries(Object.entries(motion).map(([key,value]) =>
    [key,key!=='timing' && Array.isArray(value) ? [value[index],value[index]] : value]));

const illustrativeMotion = {
  etch: [null,null,{part:'Pendulum_Throttle_Valve', pivot:'Etch_Throttle_Pivot', spin:[0,.74]}],
  generac: [null,null,[
    {part:'Inverter_Gasketed_Lid', slideY:[0,1.04], slideX:[0,-.22], timing:[0,.9]},
    {part:'Inverter_Circuit_Carrier', slideY:[0,.18], timing:[.34,1]},
  ]],
  vindeep: [null,null,{part:'Instrument_Under_Test', pivot:'Field_Needle_Pivot', tilt:[-.93,0]}],
  banco: [
    holdMotion(bancoSeating,0),
    holdMotion(bancoSeating,0),
    bancoSeating,
  ],
  usc: [null,null,{part:'Warehouse_Stock_Bin', travel:[0,.54]}],
  larsen: [null,null,[
    {part:'Crawler_Optical_Carriage', pivot:'Optical_Head_Slide', travel:[-.30,.28]},
  ]],
};

const comparisonViews = {
  etch: {frameTarget:'Etch_Control_View', frameSpan:3.65, view:[1.2,.44,1]},
  deposition: {frameTarget:'Coating_View', frameSpan:3.42, view:[.26,.64,1]},
  generac: {frameTarget:'Inverter_Board_View', frameSpan:4.26, view:[.38,.75,1]},
  usc: {frameTarget:'Warehouse_Count_View', frameSpan:2.97, view:[.22,.43,1]},
  vindeep: {frameTarget:'Pressure_Dial_View', frameSpan:1.32, view:[.09,.24,1]},
  larsen: {frameTarget:'Weld_Scan_View', frameSpan:2.21, view:[1.08,.68,1], marker:'Optical_Head_Slide'},
  banco: bancoJoint,
};

const phaseNotes = {
  etch: {
    part: 'Cl2_MFC_Valve', point: 'Chlorine flow controller', actionPart:'Pendulum_Throttle_Valve',
    actionPoint:'Exhaust throttle', spread: .16,
    phases: ['Excess chlorine goes unnoticed','Compare alarm signals as drift builds','Hold the chamber at affected wafer eight'],
    action: 'The illustrated throttle opens as the chlorine drifts. The modeled hold fires on affected wafer 8.',
    detail: 'The hold limits exposure. Repair and release require separate checks.',
  },
  deposition: {
    part: 'Wafer_Film', point: 'Film across the wafer', spread: .55,
    phases: ['Uneven baseline coating','Change the recipe settings','Check the proposed film against four limits'],
    action: 'Move from the baseline toward the proposed recipe. The illustrated film surface changes as the fitted prediction changes.',
    detail: 'The surface shape exaggerates thickness differences so they are visible. The associated number is the model prediction.',
  },
  generac: {
    part: 'Inverter_Circuit_Carrier', point: 'Circuit-board assembly', spread: 0,
    phases: ['Quote uses an older drawing','Match the part, drawing and quote','Keep the opportunity pending qualification'],
    action: 'The cover lifts to expose the board and its identification plate. I matched the approved revision and compared equivalent order volumes.',
    detail: 'The action changed the sourcing check. The hardware illustration is a reference, and the cost opportunity remains pending qualification.',
  },
  usc: {
    part: 'Warehouse_Stock_Bin', point: 'Frequently picked bin', spread: 0,
    phases: ['A busy item requires extra walking','Count stock and move busy items closer','Check accuracy and travel together'],
    action: 'Pull the warm-colored bin into the count position. I compared physical stock with the record and worked with supervisors to improve slotting.',
    detail: 'The bin movement illustrates the layout decision. It does not represent a measured travel distance.',
  },
  vindeep: {
    part: 'Instrument_Under_Test', point: 'Field pressure gauge', actionPart: 'Reference_Pressure_Dial', actionPoint: 'Reference gauge',
    spread: 0,
    phases: ['A reading can look right before calibration','Check the instrument against a reference','Record readiness for authorized review'],
    action: 'I linked calibration and equipment isolation to the inspection schedule so the authorized team could review readiness.',
    detail: 'The two gauges illustrate the reference check. No field gauge readings are invented.',
  },
  larsen: {
    part: 'Crawler_Optical_Carriage', point: 'Optical inspection carriage', spread: 0,
    phases: ['A visual check can miss a shallow flaw','Scan the same position with two sensors','Compare early flags with known flaws'],
    action: 'The optical head traverses the rail across the weld while the second probe stays centered over the seam. On the project I helped align the readings by position along the weld.',
    detail: 'The fixed coupon illustrates cross-seam sensor placement. The detection figures come from the case comparison.',
  },
  banco: {
    part: 'Banco_Radiator_Core', point: 'Tube-to-header joint', spread: 0,
    phases: ['Tilt changes the gap around the tube','Seat the tube against the guide pins','Check the straight seating before heating'],
    action: 'Replay to see the guide pins lower around the blue tube. The tube straightens and slides into the header opening.',
    detail: 'Blue identifies the moving tube and warm metal marks the opening. The inspection opening and motion are exaggerated to show the seating check. The case target clearance was 0.1 millimeter, about the thickness of a sheet of paper.',
  },
};

function comparisonFor(key, before, after) {
  const note = phaseNotes[key];
  const working = illustrativeMotion[key]?.[2];
  const pose = {part:note.part, point:note.point, spread:note.spread, yaw:0, fixedView:true,
    ...comparisonViews[key]};
  return {
    detail:note.detail,
    phases: [
      {...pose, label:'Before', title:note.phases[0], text:before, value:0, movement:working && holdMotion(working,0),
        ...(key==='generac' ? {part:'Inverter_Gasketed_Lid',point:'Closed cover'} : {}),
        ...(key==='banco' ? {point:'Tilted tube',marker:'Banco_Tube_Pivot'} : {})},
      {...pose, label:'In progress', title:note.phases[1], text:note.action, value:1, movement:working,
        part:note.actionPart ?? pose.part, point:note.actionPoint ?? pose.point,
        ...(key==='banco' ? {point:'Lowering guide pins',marker:'Banco_Alignment_Fixture'} : {})},
      {...pose, label:'After', title:note.phases[2], text:after, value:key==='etch' ? 0 : 1, movement:working && holdMotion(working,1),
        ...(key==='banco' ? {point:'Seated joint'} : {}),
        ...(key==='larsen' ? {point:'Near-surface probe',marker:'Crawler_Eddy_Current_Probe'} : {})},
    ],
  };
}

export function caseStory(station, roleId) {
  const key = projects[station] ? station : roleId;
  const role = roles.find(item => item.id === roleId);
  const base = projects[station]
    ? {...projects[station], figures: projectFigures[station]}
    : {title:role.object, context:role.name+' | Case study', frames:experience[key], chart:role.chart, controls:controls[key]};
  const follow = followThrough[key];
  const frames = [...base.frames,follow.clip].map((frame,index) => ({
    ...frame, movement:illustrativeMotion[key]?.[index],
    ...(index===2 && key!=='banco' ? {...comparisonViews[key],spread:phaseNotes[key].spread} : {}),
    ...(key==='banco' && index<=2 ? {...bancoJoint,frameSpan:1.78,spread:0,
      marker:index===2 ? 'Banco_Alignment_Fixture' : 'Banco_Tube_Pivot'} : {}),
  }));
  return {...base,frames,film:filmCases[key],before:follow.before,after:follow.after,checks:follow.checks,
    comparison:comparisonFor(key,follow.before,follow.after)};
}
