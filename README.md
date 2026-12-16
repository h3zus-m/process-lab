# Process Lab

[**Open the 8K hardware gallery**](https://h3zus-m.github.io/process-lab/gallery.html) · [Open the interactive Process Lab](https://h3zus-m.github.io/process-lab/#bridge)

Process Lab is an interactive engineering portfolio by **Harsh Nileshkumar Mistry**. It uses live three-dimensional hardware models (`Three.js` WebGL), audited engineering charts, and interactive process films to show how to detect a process drift, optimize a recipe window, verify the outcome, and keep the improvement working.

![Process Lab previews showing an etch chamber, a pressure gauge, and a before-and-after brazing fixture comparison](docs/case-study-preview.png)

## Live Web App & Source Repositories

- **Live stations** · [Plasma etch](https://h3zus-m.github.io/process-lab/#etch) · [Thin-film deposition](https://h3zus-m.github.io/process-lab/#deposition) · [Industry experience](https://h3zus-m.github.io/process-lab/#bridge)
- **Project 1 Source (`SECOM` + `180,000`-row `SQLite` Telemetry):** [`semiconductor-fdc-workbench`](https://github.com/h3zus-m/semiconductor-fdc-workbench)
- **Project 2 Source (`2^5` `PECVD` `DOE` + `20,000`-wafer Monte Carlo):** [`thin-film-doe-yield-optimizer`](https://github.com/h3zus-m/thin-film-doe-yield-optimizer)

## Run locally

Install Node.js 22 or newer, then run:

```sh
npm run build
npm start
```

Open [Process Lab](http://127.0.0.1:5175/). The workbench runs locally with zero external runtime dependencies and bundles its models, charts, fonts, and rendering libraries inside `dist/`.

## Explore the workbench

The [hardware gallery](https://h3zus-m.github.io/process-lab/gallery.html) shows the assembled and exploded views of all seven models. Each full-size image is rendered at 7,680 by 4,320 pixels, where one pixel is one picture dot. See the [hardware audit](docs/studio-audit.md) for the checks and their scope.

| Station | What you can try |
| --- | --- |
| **Plasma etch (`#etch`)** | Replay simulated chlorine gas drift (`EXC-003`), compare `CUSUM` (6 wafers), `EWMA` (7 wafers / hold at wafer 8 saving 192 of 200 wafers), `Shewhart` (13 wafers), and `PCA` (15 wafers), or switch to the public `UCI SECOM` factory benchmark. |
| **Thin-film deposition (`#deposition`)** | Adjust all five chamber knobs (`RF` power, pressure, silane/nitrous oxide ratio, electrode gap, platen temperature), check all four simultaneous quality specs, and compare the Baseline vs. `SLSQP` Golden Recipe (`93.66%` to `99.64%` yield, `Cpk 0.51` to `2.96`). |
| **Industry bridge (`#bridge`)** | Select from five hardware and operations cases ordered to match Harsh's resume. Highlight or frame a subsystem, inspect ownership boundaries, and connect the work to wafer manufacturing. A link such as `?case=banco#bridge` opens a specific case. |

Select **Open process film** to step through Situation, Task, Action, Result, and Keep it working. **Compare three phases** holds the model at the same angle as you scrub the intervention. **How this maps to my résumé** connects each claim directly to its chapter, and **Evidence advisor** answers technical queries directly from verified studies.

Every station has an **Export hardware stills up to 8K** panel. Choose the current model angle, then save a landscape or vertical still. The landscape 8K output is 7,680 by 4,320 pixels. The phase comparison can also save an 8K still or export an 8K motion clip on supported browsers.

The equipment models are educational CAD reconstructions. Case notes clearly separate simulations, reported outcomes, and projected or pending opportunities.

## Verify or rebuild

```sh
npm run check
npm test
```

To regenerate the 3D assets and studio stills with Blender 5.2:

```sh
blender --background --python-exit-code 1 --python blender-bridge/generate_pcs_assets.py
blender --background --python-exit-code 1 --python blender-bridge/verify_geometry.py
blender --background --python-exit-code 1 --python blender-bridge/verify_renders.py -- etch-chamber-fdc pecvd-chamber-doe bridge-hardware bridge-studio
blender --background --python-exit-code 1 --python blender-bridge/render_studio.py
```

With Pillow available, run `python blender-bridge/studio_images.py` after rendering to refresh the reduced-size gallery previews from the original stills.
