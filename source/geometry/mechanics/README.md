# Mechanical Assembly Helpers (`source/geometry/mechanics/`)

4 focused doors:

| Door | Purpose | Modules |
| --- | --- | --- |
| [`enclosure/`](enclosure/) | Port shrouds, stepped overlap lips, apertures, hinges, desk grounding, precision features | `port_shroud.omg`, `overlap_lip.omg`, `aperture.omg`, `hinge.omg`, `desk_ground.omg`, `precision_features.omg` |
| [`fasteners/`](fasteners/) | Process-aware fits, ISO metric bosses/inserts, PCB-driven mates, counterbored screw wells | `fits.omg`, `fit.omg`, `fasteners_cad.omg`, `enclosure_mates.omg`, `screw_well.omg` |
| [`structural/`](structural/) | 3D-print DFM checks, statics, and structural stands | `dfm_print.omg`, `statics.omg`, `structural.omg` |
| [`cables/`](cables/) | Socket-driven PBD wire harness & C² cubic B-spline routing | `cable_harness.omg`, `cable_spline.omg` |
