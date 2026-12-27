# Process Lab

**Harsh Nileshkumar Mistry** · Semiconductor process control

I built three interactive studies around one question. When does the evidence justify stopping a process or changing a recipe?

## Try the lab

If you have the portable edition, extract the entire folder and open `index.html` in a current desktop browser. The local model, calculations and process films run without installation. Project and dataset links require a connection.

Select **Play all stations** for the full two-minute demonstration, or **Play this station** to start the current study. Models load before the clock starts. Pause to discuss a result, use the arrow keys to step, or press Escape to explore the current settings. Starting a demonstration resets its station settings. Turning on reduced motion keeps the assembly still. Optional narration depends on browser voice support. With narration on, a step can stay visible longer so the voice can finish.

| Station | Try this | What to look for |
| --- | --- | --- |
| Plasma etch | Select **Start gas drift**, then **Check the next wafer**. | The first warning arrives on wafer 7. The moving average triggers a simulated hold on wafer 8. The remaining 192 wafers stay out of the chamber even if you later replay the original trace. |
| Factory benchmark, inside plasma etch | Switch between **Later production** and **Five mixed groups** at the same cutoff. | On later records all three cutoffs miss 26 of 26 failures. A low false-alarm rate by itself does not make the model suitable for stopping production. |
| Thin-film deposition | Choose **Golden recipe**, then **Change gas mix**. | All four checks can pass at the exact settings while small changes spoil the optical result. Compare 19,929 and 15,873 passes in 20,000 trials. |
| Industry bridge | Open Banco Products, select a guide pin, then **Compare phases**. | The tube straightens before insertion. The ownership tab separates individual work, partner approvals and the source of each figure. |

The equipment is reconstructed for teaching. Gas lines indicate the direction of flow through the openings. They do not model fluid speed or chemistry. Color and height exaggerate the unevenness of a coating. Physical confirmation is needed before production use.

## Study sources

- [Chamber simulation and alarm rules](https://github.com/h3zus-m/semiconductor-fdc-workbench) and [the public manufacturing dataset](https://archive.ics.uci.edu/dataset/179/secom). The benchmark counts records, with one pass or failure label per row.
- [Coating experiment and solver](https://github.com/h3zus-m/thin-film-doe-yield-optimizer). Each recipe receives the same small setting deviations and measurement errors. An individual wafer must meet all four limits. The study reports 99.64% after rounding. The lab shows the exact 19,929 out of 20,000, or 99.645%.
- [Hardware gallery](https://h3zus-m.github.io/process-lab/gallery.html) and [geometry checks](docs/studio-audit.md). Each full-size still has 7,680 by 4,320 picture dots and loads on demand. The hosted gallery is a separate release from the local application.
- [Printable overview](docs/process-lab-brief.html) and [verification notes](docs/decision-checks.md).

## Build and verify

Use Node.js 22 or newer. The browser receives a precompiled C++ simulation and bundled Three.js models. No package installation is needed for the regular build.

```sh
npm run check
npm run build
npm test
node portable.mjs
npm start
```

Open [the local server](http://127.0.0.1:5175/). The build creates the static site in `dist`. The portable generator embeds executable modules and data in `.runtime/portable/index.html` and keeps images, styles and licenses alongside. Keep those files together. The C++ source lives in [simulation/recipe.cpp](simulation/recipe.cpp). Recompile with `npm run compile` using Zig 0.14.1 on the command path or set `ZIG` to its executable. Repeat the build and tests after recompiling.

To regenerate the 3D assets and studio stills with Blender 5.2:

```sh
blender --background --python-exit-code 1 --python blender-bridge/generate_pcs_assets.py
blender --background --python-exit-code 1 --python blender-bridge/verify_geometry.py
blender --background --python-exit-code 1 --python blender-bridge/verify_renders.py -- etch-chamber-fdc pecvd-chamber-doe bridge-hardware bridge-studio
blender --background --python-exit-code 1 --python blender-bridge/render_studio.py
```

With Pillow available, run `python blender-bridge/studio_images.py` after rendering to refresh the reduced-size gallery previews from the original stills.

## Playback checks

With Playwright and Chrome installed, run `node tests/browser.mjs`, `node tests/autoplay.mjs` and `node tests/tour-recovery.mjs` against the local server. The playback test also accepts an absolute file address for an extracted portable build. It checks the full sequence and three independent station runs. Recovery tests use a controlled missing-data fixture and simulated voice events.
