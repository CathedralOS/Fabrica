# Manufacturing Exports (`source/manufacturing/`)

Diablo-style package map — `build.omg` + 5 focused doors:

| Door | Purpose | Modules |
| --- | --- | --- |
| [`archive/`](archive/) | CRC32, ZIP32, and complete JLCPCB fab-pack bundler | `crc32.omg`, `zip32.omg`, `fab_pack.omg` |
| [`three_mf/`](three_mf/) | 3MF container, print-bed plates, shell & XML writers | `three_mf.omg`, `three_mf_shell.omg`, `three_mf_xml.omg`, `plate_3mf.omg` |
| [`mesh/`](mesh/) | Exact position welding, binary STL and Wavefront OBJ exporters | `stl.omg`, `obj.omg`, `weld.omg`, [recover.omg](mesh/recover.omg) |
| [`cad/`](cad/) | Analytic STEP AP214 & dimensioned SVG blueprints | [Validated drilled stock](cad/drill_plate.omg), `step_ap214.omg`, `solid_step.omg`, `svg_blueprint.omg` |
| [`tests/`](tests/) | Export verification tests | [Gauge tests](tests/drill_plate_test.omg), `blueprint_step_test.omg`, `three_mf_test.omg` |

[Gerber ZIPs](archive/fab_pack.omg) contain 12 entries for two-layer boards and 14 for four-layer boards. `pth-drill.drl` contains plated holes and G85 slots. `npth-drill.drl` contains mechanical holes. Both use metric coordinates, independent tool tables and the Gerber origin. An unused class gets a file with no hits. When upgrading, replace any earlier combined `drill.drl` in the job. Mixing the two sets can double-drill a board. Use the exported `ZIP_ENTRIES_2L` and `ZIP_ENTRIES_4L` constants for archive checks. Run [electrical readback](../pcb/cam/readback/README.md) on the plotted files and verify process rules independently before manufacture.

For a through-drilled rectangular fixture, supply a `StepPart` and minimum edge and inter-hole web in integer micrometres to [drill_plate.write](cad/drill_plate.omg). Inspect `issue` before using the returned byte count. The exporter writes analytic AP214 cylinders and checks the shell and surface counts. Verify the resulting stock and seating path independently in the assembly.

## Recheck an installed FCAD asset

[recover.from_fcad](mesh/recover.omg) decodes the base64 asset using [cad_asset](../geometry/cad_ingest/cad_asset.omg) at unit scale in millimetres, [welds](mesh/weld.omg) vertices split on exactly equal positions and rebuilds paired halfedges. Supply decode and weld scratch for the render vertex count, a power-of-two slot count and remapping storage. Reserve at least three indices and three halfedges per triangle. Supply solid output buffers, a freeform surface slot and hash storage for pairing. Require the returned solid verification report to pass before performing a clearance check.

The result contains the exported triangles in their unposed frame. Recovering an asset cannot restore its construction features, material assignments or analytic surfaces. Apply the assembly transform separately. No epsilon merge is applied. Restore and label each critical part separately so a failed check can name the colliding pair.

[Tests](tests/recover_test.omg) exercise unit scale, split normals, a missing face and exhausted weld storage. Run `omega build --offline --compare-tests --group RecoverTests::run source/manufacturing/build.omg` from the repository root.

## Print artwork

Use [print_mask](cad/print_mask.omg) for a 1:1 SVG transfer on a planar face. Call `start` with the physical stock dimensions in millimetres. Call `begin` with a 24-bit RGB swatch, `contour` for each positive-area sketch including counters and `seal` to finish an even-odd path. Repeat for other shapes and colours. Coordinates are relative to the sheet centre with +Y up. The writer converts the coordinates to SVG and rounds to a micrometre. Reject the whole file if a call fails or `finish` returns zero. [Tests](tests/print_mask_test.omg) cover scale, orientation, counter registration and clipped, incomplete or empty work.

Check the planar seat and edge clearance in the design. RGB swatches give intended appearance. The printing process, colour matching and allowable line width need separate qualification.
