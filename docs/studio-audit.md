# Hardware gallery audit

The seven studies are original teaching reconstructions. An exploded view spreads an assembly apart so the parts can be examined, like laying out a mechanism on a workbench. The scale, spacing and motion illustrate how each mechanism works. Model files and images are intended for public education.

## Geometry and motion

| Study | What the assembly demonstrates | Check |
| --- | --- | --- |
| Plasma etch | Gas distribution, wafer support and rotary exhaust throttle | Reimported the exported mesh and traced 118 open holes through the distributor. Checked solid material between the holes and the lid fitting. |
| Thin-film deposition | Two gas feeds merging at the lid and an adjustable internal electrode | Traced 118 open holes. Checked the shared inlet and clearance between the illustrated glow and electrode at both slider limits. |
| Solar microinverter | Finned cover, gasket and board with copper windings | Checked that the highest internal parts clear the closed cover and that the gasket reaches the cover and sidewall. |
| Warehouse count rack | Three individual packages in the count bin | Counted three distinct models and checked that their bottoms meet the tote floor. |
| Pressure calibration bench | Reference gauge, field gauge and shared plumbing | Checked that the needles use separate materials and the field needle retains its own pivot. |
| Weld inspection crawler | Optical carriage sweeping across a weld with a centered second probe | Checked that the optical head stays on its rail and the second probe does not sweep sideways. |
| Radiator brazing fixture | Guide pins, straight tube insertion and visible header opening | Checked from the motion sequence that the guides finish lowering and the tube straightens while retracted before insertion starts. |

Run `blender --background --python-exit-code 1 --python blender-bridge/verify_geometry.py` for the reimport checks. The application tests independently check the named model parts, animation ordering, and published asset bundle.

## Rendering

Blender 5.2.3 long-term support rendered each assembled and exploded view from the published geometry. The lighting uses separate key, edge and fill sources. Brushed and bead-blasted finishes vary how light scatters across the surface. All full-size images are 7,680 by 4,320 pixels, with one pixel representing one picture dot. The gallery initially loads small previews. The full-size files load when selected.

Reproduce the masters with `blender --background --python-exit-code 1 --python blender-bridge/render_studio.py`. Generate the linked previews with Pillow using `python blender-bridge/studio_images.py`. For a graphics card with less memory, pass `-- --tiles` to Blender and set `PROCESS_LAB_STITCH_PYTHON` to the Python executable with Pillow. This combines four native image regions without increasing their resolution.


## Release verification

- Decoded all 14 full-size images and visually reviewed both poses for every model. Reran the exploded chamber images to remove a visible studio backdrop edge. The final render logs contained no shadow-buffer or memory errors.
- Checked the gallery at 320, 390, 768 and 1,440 pixels wide. Confirmed the keyboard skip link, opened all seven interactive models and opened a full-size image in the browser.
- Ran the syntax checks and 12 automated checks. They cover the image sizes, distinct assembled and exploded poses, lightweight previews, model references, motion order, numerical baselines, and the contents of the public build.

The engineering details illustrate the supplied cases. Manufacturing dimensions, tolerances, physical flow, and field performance would require equipment drawings and physical validation.
