# Reproducing the three decisions

The workbench compares a warning, a decision to stop, and the evidence for releasing a recipe. A dashboard light can turn on before the driver pulls over. Counting lights and counting stops answer different questions.

## Chamber trace

The [original detector](https://github.com/h3zus-m/semiconductor-fdc-workbench/blob/0c642b9ff7b96be3f0fa43167914dda21986aab2/simulator/spc_anomaly_engine.py) supplies a healthy reference from 250 simulated wafers. For every subsequent wafer, the moving average carries forward 80% of the previous value and takes 20% from the new one. See the [National Institute of Standards and Technology explanation](https://www.itl.nist.gov/div898/handbook/pmc/section3/pmc324.htm). The separate [cumulative sum](https://www.itl.nist.gov/div898/handbook/pmc/section3/pmc323.htm) accumulates small excesses.

| First signal in this injection | Affected wafer | Included in the hold rule |
| --- | ---: | --- |
| Cumulative sum | 7 | No |
| Moving average | 8 | Yes |
| Single large reading | 14 | No |
| Nine-sensor pattern check | 16 | Yes |

The first affected wafer has chart offset zero. The hold includes the triggering wafer. The [containment model](https://github.com/h3zus-m/semiconductor-fdc-workbench/blob/0c642b9ff7b96be3f0fa43167914dda21986aab2/simulator/containment_analysis.py) leaves 192 of 200 wafers unprocessed. Multiplying 192 by the assumed $2,300 loss per wafer gives $441,600 of possible scrap avoided. That excludes false holds, intervention costs and any chance of recovery. The elapsed time between the first and eighth wafer starts was 8.4 minutes. The separate dispatch estimate of 0.7 hours includes scheduling assumptions.

The browser replays chlorine measurements. The nine-sensor event comes from the original analysis. Clearing the moving average at the known simulated repair reduced its healthy flags from 14 to zero. The combined rule still flagged 15 of 650 healthy records. On real equipment, a verified repair would have to justify resetting the reference.

## Public records

The [University of California, Irvine semiconductor manufacturing data](https://archive.ics.uci.edu/dataset/179/secom) contain 590 raw measurement columns. Labels and timestamps accompany the records. The [original classifier](https://github.com/h3zus-m/semiconductor-fdc-workbench/blob/0c642b9ff7b96be3f0fa43167914dda21986aab2/04_smart_fdc_classifier.py) combines 300 decision trees. The browser displays counts from a reproducible replay of its scores. It does not retrain the forest.

| Cutoff | Later failures caught out of 26 | Later passes flagged out of 463 | Mixed failures caught out of 104 | Mixed passes flagged out of 1,463 |
| --- | ---: | ---: | ---: | ---: |
| 0.40 | 0 | 9 | 44 | 192 |
| 0.45 | 0 | 2 | 29 | 124 |
| 0.50 | 0 | 1 | 21 | 79 |

The mixed groups overlap the later records. Their counts must stay separate. All three cutoffs miss every failure in the later period. That evidence argues for observation only. [Threshold selection guidance](https://scikit-learn.org/stable/modules/classification_threshold.html) explains why selecting the alarm setting and evaluating it require separate data.

## Thin film

The [original coating study](https://github.com/h3zus-m/thin-film-doe-yield-optimizer/blob/2fa66346fa3be08228e30990442564a544559e98/03_robust_solver_fmea.py) fits four equations to 32 simulated settings. The browser reruns a common set of 20,000 changes in settings and measurement errors. The C++ code runs as WebAssembly, a compiled program inside the browser. The JavaScript fallback uses the same inputs. A wafer passes only when all four checks pass together.

| Recipe | Passed | Uneven | Slow | Stress outside limits | Optical miss | Settings outside experiment |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | 18,732 | 1,266 | 0 | 0 | 3 | 0 |
| Golden | 19,929 | 0 | 33 | 0 | 38 | 1,801 |
| Golden with gas ratio 0.190 | 15,873 | 0 | 0 | 0 | 4,127 | 1,801 |

The gas ratio is the silane flow divided by the nitrous oxide flow, like syrup divided by water in a drink. The test changes that proportion while holding the other four settings fixed. One baseline wafer misses two checks. Trials beyond the studied settings stay in the comparison and require physical confirmation. The simulation file packs nine deviations per wafer using 32-bit numbers. The generator verifies each pass decision against the full-precision baseline and golden runs.

## Local checks

Use the existing source checkouts for the independent checks. Paths below assume the current project layout. None of these verification commands need a factory connection. The browser check uses Playwright 1.65.1 and installed Chrome. Start the server in a separate terminal. The Python scripts record the tested package versions in their headers.

```sh
npm run check
npm run build
npm test
node tests/browser.mjs http://127.0.0.1:5175/
python -B tests/check-etch.py ../projects/github_manual_projects/semiconductor-fdc-workbench/simulator
python -B tests/reproduce-benchmark.py ../projects/github_manual_projects/semiconductor-fdc-workbench/data/secom
python -B tests/generate-trials.py --check
```

Reference build environment: Windows, Node.js 24.19.0, Zig 0.14.1, Chrome 159.0.8154.59, Python 3.12.7. The checks cover this educational model and the supplied records. The drawings do not establish machine dimensions or physical process behavior.
