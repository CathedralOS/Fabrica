# Mechanical Assembly Helpers (`source/geometry/mechanics/`)

Select the subsystem for the measurement or part.

| Subsystem | Purpose | Modules |
| --- | --- | --- |
| [`enclosure/`](enclosure/) | Port shrouds, stepped overlap lips, apertures, hinges, desk grounding, precision features | `port_shroud.omg`, `overlap_lip.omg`, `aperture.omg`, `hinge.omg`, `desk_ground.omg`, [pitch_support.omg](enclosure/pitch_support.omg), `precision_features.omg` |
| [`fasteners/`](fasteners/) | Process-aware fits, ISO metric bosses/inserts, PCB-driven mates, counterbored screw wells | `fits.omg`, `fit.omg`, `fasteners_cad.omg`, `enclosure_mates.omg`, `screw_well.omg` |
| [`structural/`](structural/) | 3D-print DFM checks, statics, and structural stands | `dfm_print.omg`, `statics.omg`, `structural.omg` |
| [`cables/`](cables/) | Socket-driven PBD wire harness & C² cubic B-spline routing | `cable_harness.omg`, `cable_spline.omg` |

## Set a symmetric assembly on a plane

Use [pitch_support.seat](enclosure/pitch_support.omg) for a rigid assembly that can rotate about X but must retain zero roll. Supply the active prefix of the loft vertices in centimetres, any additional contact vertices in millimetres, and the centre of mass in millimetres. Include every exposed support. Do not infer the mass centre from vertex density.

Each iteration fits a line through the lowest points on opposite sides of the mass centre in Z. It tests that line against the complete vertex set. After convergence the solver uses the final rotation to find the lowest height and contact points. The resulting pose uses the [desk grounding convention](enclosure/desk_ground.omg). It is independent of vertex order and uses constant scratch storage.

Require both `ok` and `stable`. Missing or invalid geometry, no front or rear span, and exhaustion of the iteration budget give an invalid result. Stability requires a triangle of actual contacts enclosing the projected mass centre, including its boundary. The returned witnesses use the unrotated frame. The 0.000001 mm contact tolerance only handles arithmetic error. Check separately for load, compliance and rocking. The solver tests the lateral extremes of the front and rear contacts and can leave more complex footprints unresolved. Use [desk_ground](enclosure/desk_ground.omg) to investigate a pose that also requires roll.

[DeskGroundTests](../tests/mechanics/desk_ground_test.omg) include mixed units, a narrow foot among 1,025 vertices, permutation and an off-centre load.
