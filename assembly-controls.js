export const stations = {
  etch: {
    title: 'Plasma etch chamber', nav: 'Plasma etch', study: 'Fault detection', icon: 'pulse',
    description: 'A gas valve can drift a little on each wafer. Replay the sensor readings to see when the chamber should stop.',
    map: {
      hardware: ['Inspect the chamber', 'Trace chlorine from the flow controller to the wafer.'],
      experiment: ['Run the drift replay', 'Step from the first affected wafer to the chamber hold.'],
      evidence: ['Read the process charts', 'Check how early action changes the simulated loss.'],
    },
    asset: 'etch-chamber-fdc', defaultPart: 'Cl2_MFC_Valve',
    parts: [
      ['Cl2_MFC_Valve', 'Chlorine flow controller', 'Like a metering tap, this valve sets how much chlorine enters the chamber. Extra flow changes how much material the process removes.'],
      ['RF_Match_Network', 'Power matching network', 'Like tuning a radio, this circuit matches the power source to the glowing gas. Power bouncing back toward the source can flag a poor match or an electrical arc.'],
      ['Pendulum_Throttle_Valve', 'Exhaust throttle', 'Like a partly open drain, this blade sets how fast gas leaves. The teaching model shows a centered rotary plate. Repeated swings in the recorded valve angle can make pressure unstable.'],
      ['ESC_Helium_Chuck', 'Helium-cooled chuck', 'Electrical attraction holds the wafer down. Helium carries heat from its back into the cooled support, like thermal paste beneath a computer chip. A leaking seal weakens that heat path.'],
      ['Wafer_300mm', 'Silicon wafer', 'The patterned silicon disk is 300 millimeters across, about the width of a dinner plate. The chamber removes exposed material from its surface.'],
    ],
    metrics: [['5,000','Simulated wafers'], ['4','Injected faults'], ['192 / 200','Wafers protected in drift case']],
    source: 'https://github.com/h3zus-m/semiconductor-fdc-workbench',
  },
  deposition: {
    title: 'Thin-film deposition', nav: 'Thin-film deposition', study: 'Recipe optimization', icon: 'layers',
    description: 'Grow an insulating layer on silicon, like glazing a plate. Adjust five settings and watch what happens to all four quality targets.',
    map: {
      hardware: ['Inspect the deposition chamber', 'Follow the gas mixture to the heated wafer.'],
      experiment: ['Tune the recipe', 'Adjust five settings and check all four film targets.'],
      evidence: ['Read the experiment charts', 'See the trade-off between an even coating and other targets.'],
    },
    asset: 'pecvd-chamber-doe', defaultPart: 'Wafer_Film',
    parts: [
      ['RF_Power_Supply','Plasma power supply','The supply delivers rapidly alternating electrical energy. Like turning up a microwave, changing its power changes the energy available to the gas.'],
      ['Showerhead_Electrode_Gap','Showerhead electrode','Real openings in this model spread gas over the wafer like holes in a showerhead. Adjust the gap to move the internal plate while the lid and its gas fitting stay seated.'],
      ['Chamber_Vacuum_Body','Vacuum vessel','The sealed metal body keeps room air out. A pump lowers the pressure inside so gas particles can travel farther between collisions.'],
      ['Gas_Mixing_Manifold_SiH4_N2O','Gas mixing manifold','Two feeds supply silane and nitrous oxide into one shared outlet. Like changing the proportions of ingredients in a glaze, their flow ratio changes the material deposited.'],
      ['Heated_Platen_300mm','Heated platen','This heated support warms the wafer like a pan warming a crepe. Its temperature influences how the coating forms.'],
      ['Wafer_Film','Silicon dioxide film','A thin glass-like layer insulates the silicon. Surface relief and color here exaggerate the predicted thickness spread so changes are visible.'],
    ],
    metrics: [['32','Designed experimental runs'], ['5','Adjustable settings'], ['20,000','Simulated wafers per recipe']],
    source: 'https://github.com/h3zus-m/thin-film-doe-yield-optimizer',
  },
  bridge: {
    title: 'Cross-industry bridge', nav: 'Industry bridge', study: 'Transferable controls', icon: 'bridge',
    description: 'Explore five engineering projects and see how each one applies to controlling a wafer factory.',
    map: {
      hardware: ['Inspect the assembly', 'See where the physical check happens.'],
      experiment: ['Choose a work case', 'Switch among five projects and their hardware.'],
      evidence: ['Check ownership and evidence', 'See who did what and where the results came from.'],
    },
    asset: 'bridge-hardware', defaultPart: 'Generac_PM820',
    parts: [
      ['Generac_PM820','Generac microinverter','A sealed power converter turns rooftop solar direct current (DC) electricity into 240-volt alternating current (AC, 60 cycles per second) for a home. An approved part revision and a purchasing specification must match before order release.'],
      ['Banco_Brazing_Fixture','Banco brazing fixture','Guide pins hold radiator tubes upright and preserve a narrow space around each rim. The furnace melts filler metal so it can flow into that space and bond the tube to the plate.'],
      ['LT_Weld_Crawler','Larsen & Toubro weld crawler','A two-axis magnetic carriage moves optical laser and eddy-current probes along welded pressure pipe seams to flag hidden surface flaws before costly radiography (X-ray).'],
      ['Vindeep_Calibration_Bench','Vindeep calibration bench','High-pressure boiler and vessel inspections across 12 industrial plants rely on valid gauge calibration certificates and documented equipment isolation before testing begins.'],
      ['USC_Picking_Bin','University distribution bins','Across 1,000+ stock-keeping units (SKUs), rolling blind shelf counts before checking digital screens prevent physical bin locations from drifting out of sync with enterprise records.'],
    ],
    metrics: [['5','Industry roles audited'], ['4','Stakeholder control lenses'], ['2','Engineering degrees integrated']],
  },
};

export const roleGroups = {
  generac: 'Generac_PM820', banco: 'Banco_Brazing_Fixture', larsen: 'LT_Weld_Crawler',
  vindeep: 'Vindeep_Calibration_Bench', usc: 'USC_Picking_Bin',
};

export const views = {
  iso: [0.66, 0.43, 1], front: [0, 0, 1], top: [0, 1, 0.0001],
};

export const tourSteps = [
  ['etch', 'Read the chamber', 'Start with the chlorine valve. When it admits extra gas, the etch can change across successive wafers.'],
  ['etch', 'Replay the drift', 'Watch the small changes accumulate. A detector warning and the chamber hold occur on different wafers.', 'runExcursion'],
  ['etch', 'Try real factory data', 'A detector trained on older wafers can flag healthy later ones. Compare the time periods used to score each method.', 'selectBenchmark'],
  ['deposition', 'Change the recipe', 'Compare the starting recipe with the optimized one. Check all four quality targets before accepting the setting.', 'applyGolden'],
  ['bridge', 'Trace a physical check', 'Inspect the brazing fixture. Guide pins keep a radiator tube aligned before heat seals it into place.', 'banco'],
];
