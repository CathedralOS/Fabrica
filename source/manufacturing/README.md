# Manufacturing Exports (`source/manufacturing/`)

Diablo-style package map — `build.omg` + 5 focused doors:

| Door | Purpose | Modules |
| --- | --- | --- |
| [`archive/`](archive/) | CRC32, ZIP32, and complete JLCPCB fab-pack bundler | `crc32.omg`, `zip32.omg`, `fab_pack.omg` |
| [`three_mf/`](three_mf/) | 3MF container, print-bed plates, shell & XML writers | `three_mf.omg`, `three_mf_shell.omg`, `three_mf_xml.omg`, `plate_3mf.omg` |
| [`mesh/`](mesh/) | Exact position welding, binary STL and Wavefront OBJ exporters | `stl.omg`, `obj.omg`, `weld.omg` |
| [`cad/`](cad/) | Analytic STEP AP214 & dimensioned SVG blueprints | `step_ap214.omg`, `solid_step.omg`, `svg_blueprint.omg` |
| [`tests/`](tests/) | Export verification tests | `blueprint_step_test.omg`, `three_mf_test.omg` |
