# Process Lab

Process Lab is an interactive engineering portfolio by **Harsh Nileshkumar Mistry**. It uses live three-dimensional models, engineering charts, and short process films to show how to detect a problem, make a change, verify the outcome, and keep the improvement working.

![Process Lab previews showing an etch chamber, a pressure gauge, and a before-and-after brazing fixture comparison](docs/case-study-preview.png)

## Run locally

Install Node.js 22 or newer, then run:

```sh
npm run build
npm start
```

Open [Process Lab](http://127.0.0.1:5175/). The workbench runs locally and includes its models, charts, and rendering libraries. The original project evidence links open on GitHub.

## Explore the workbench

| Station | What you can try |
| --- | --- |
| Plasma etch | Replay a simulated gas-flow drift, compare alarm rules, and see where an early chamber hold limits exposure. The separate public-data benchmark shows how the model performed on later wafers. |
| Thin-film deposition | Adjust the chamber settings, compare the baseline and proposed coating recipes, and inspect the original experiment charts. |
| Industry bridge | Select from five cases covering component sourcing, warehouse flow, inspection readiness, robotic weld inspection, and brazing quality. |

Select **Open process film** to work through Situation, Task, Action, Result, and Keep it working. **Compare three phases** holds the model at the same angle as you move through the intervention. **How this maps to my résumé** connects each claim to its chapter.

The portrait film renders at 4,320 by 7,680 pixels, the dots that make up the image. The landscape comparison renders at 7,680 by 4,320 pixels. Compatible browsers can export the video at 24 frames per second. A studio still and written explanation are available when the browser cannot render live graphics.

The equipment models are educational reconstructions. The case notes distinguish simulations, reported outcomes, and projected opportunities.

## Verify or rebuild

```sh
npm run check
npm test
```

To regenerate the bridge assembly and studio stills with Blender 5.2:

```sh
blender --background --python-exit-code 1 --python blender-bridge/generate_pcs_assets.py -- bridge-hardware
blender --background --python-exit-code 1 --python blender-bridge/verify_renders.py -- bridge-studio
```
