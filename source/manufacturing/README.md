# Manufacturing Exports (`source/manufacturing/`)

Diablo-style package map — `build.omg` + 5 focused doors:

| Door | Purpose | Modules |
| --- | --- | --- |
| [`archive/`](archive/) | CRC32, ZIP32, and complete JLCPCB fab-pack bundler | `crc32.omg`, `zip32.omg`, `fab_pack.omg` |
| [`three_mf/`](three_mf/) | 3MF container, print-bed plates, shell & XML writers | `three_mf.omg`, `three_mf_shell.omg`, `three_mf_xml.omg`, `plate_3mf.omg` |
| [`mesh/`](mesh/) | Exact position welding, binary STL and Wavefront OBJ exporters | `stl.omg`, `obj.omg`, `weld.omg` |
| [`cad/`](cad/) | Analytic STEP AP214 & dimensioned SVG blueprints | [Validated drilled stock](cad/drill_plate.omg), `step_ap214.omg`, `solid_step.omg`, `svg_blueprint.omg` |
| [`tests/`](tests/) | Export verification tests | [Gauge tests](tests/drill_plate_test.omg), `blueprint_step_test.omg`, `three_mf_test.omg` |

For a through-drilled rectangular fixture, supply a `StepPart` and minimum edge and inter-hole web in integer micrometres to [drill_plate.write](cad/drill_plate.omg). Inspect `issue` before using the returned byte count. The exporter writes analytic AP214 cylinders and checks the shell and surface counts. Verify the resulting stock and seating path independently in the assembly.
