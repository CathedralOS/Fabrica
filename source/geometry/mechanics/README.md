# Mechanical Assembly Helpers (`source/geometry/mechanics/`)

Select the subsystem for the measurement or part.

| Subsystem | Purpose | Modules |
| --- | --- | --- |
| [`enclosure/`](enclosure/) | Port shrouds, stepped overlap lips, apertures, hinges, [swing keys](enclosure/swing_cap.omg), desk grounding, precision features | `port_shroud.omg`, `overlap_lip.omg`, `aperture.omg`, `hinge.omg`, `desk_ground.omg`, [pitch_support.omg](enclosure/pitch_support.omg), `precision_features.omg` |
| [`fasteners/`](fasteners/) | Process-aware fits, ISO metric bosses/inserts, PCB-driven mates, counterbored screw wells | `fits.omg`, `fit.omg`, `fasteners_cad.omg`, `enclosure_mates.omg`, `screw_well.omg` |
| [`structural/`](structural/) | 3D-print DFM checks, statics, and structural stands | `dfm_print.omg`, `statics.omg`, `structural.omg` |
| [`cables/`](cables/) | Socket-driven PBD wire harness & C² cubic B-spline routing | `cable_harness.omg`, `cable_spline.omg`, [formed_lead.omg](cables/formed_lead.omg) |

## Form a conductor onto a solder pad

[formed_lead.omg](cables/formed_lead.omg) builds a constant rectangular section from a pin to a flat, centred foot. The land frame uses millimetres, with +X across the pad, +Y in the direction of the toe and +normal up from the copper. Supply the centre of the pin-side end and the initial lateral slope dX/dY in this frame. The horizontal fanout ends tangent to a pair of opposite quarter bends. Both specified radii apply at the centre line.

Call `fits` with actual land dimensions and required margin. It rejects short spans, undercut bends and excessive curvature of the planar offset. Supply a right-handed orthonormal land frame and empty solid storage to `build`. The resulting 27 stations require at least 108 vertices and 212 triangles. Pair the solid and check neighboring conductors, component clearance, process limits and bend allowance separately. The model assumes constant section and ideal bend geometry. See [tests](../tests/mechanics/formed_lead_test.omg).

## Size a captive paddle

Use [captive_cap](enclosure/captive_cap.omg) to drive a rolled rectangular key, through-opening and retaining land from a single dimension set. The frame points inward from the exposed face. Use `opening` as the negative cutter and `bearing` for the stock raised on the inside wall. Loft stations 0–7 with `profile` at the corresponding `depth`. The two stations at the same depth form the retaining shoulder. The corner centres are common and all sections use the same arc count. Reject empty, overflowed or mismatched outlines.

The nominal offsets are radii. Corner chords reduce the gap between matching facets. Check the as-built fit, wall, assembly direction, retention and motion against the finished shell. [CaptiveCapTests](../tests/mechanics/captive_cap_test.omg) exercise the dimension and section contract.

## Set a symmetric assembly on a plane

Use [pitch_support.seat](enclosure/pitch_support.omg) for a rigid assembly that can rotate about X but must retain zero roll. Supply the active prefix of the loft vertices in centimetres, any additional contact vertices in millimetres, and the centre of mass in millimetres. Include every exposed support. Do not infer the mass centre from vertex density.

Each iteration fits a line through the lowest points on opposite sides of the mass centre in Z. It tests that line against the complete vertex set. After convergence the solver uses the final rotation to find the lowest height and contact points. The resulting pose uses the [desk grounding convention](enclosure/desk_ground.omg). It is independent of vertex order and uses constant scratch storage.

Require both `ok` and `stable`. Missing or invalid geometry, no front or rear span, and exhaustion of the iteration budget give an invalid result. Stability requires a triangle of actual contacts enclosing the projected mass centre, including its boundary. The returned witnesses use the unrotated frame. The 0.000001 mm contact tolerance only handles arithmetic error. Check separately for load, compliance and rocking. The solver tests the lateral extremes of the front and rear contacts and can leave more complex footprints unresolved. Use [desk_ground](enclosure/desk_ground.omg) to investigate a pose that also requires roll.

[DeskGroundTests](../tests/mechanics/desk_ground_test.omg) include mixed units, a narrow foot among 1,025 vertices, permutation and an off-centre load.


## Cut a pocket for a pivoting lever

[swing_cap.omg](enclosure/swing_cap.omg) lays a straight or curved bar with semicircular ends on a planar sketch. Specify the pivot and the vector from pivot to first end centre, the tangent direction, centreline arc length, signed bend, half-width and signed angular stroke. Angles use radians. Reflection reverses local X about the pivot, so use `signed_throw` for the resulting motion. Use `station` to place a switch at a distance along the centreline. Local positive normal points left of the tangent before reflection.

1. Generate matching rings with `outline` at stroke 0 and nonnegative radial insets. Feed these to [loft_sketches](../solid_kernel/ops/solid_sweep.omg) in mounting-height order. A zero inset defines the largest profile.
2. Generate `pocket` with the desired radial running gap. [Extrude](../solid_kernel/ops/solid_prims.omg) it through the height of the moving part with independent axial clearance. Both sketch functions clear their output on failure. Check the returned boolean before consuming any points.
3. Check the resulting solids, guides, hard stops and nearby parts. The profile covers only the specified bar. Include any additional features in the fit review.

At each station the centre of a moving section stays within `2(d + s) sin(|throw| / 4)` of its mid-stroke position, where d is the pivot offset magnitude and s is centreline distance. Expanding each disk by that amount plus the running gap encloses every intermediate position. The cutter joins the tangents of these expanding disks and pads the result for chord error on both polygons. This conservative estimate can leave more space near a tip than a tightly fitted stop requires. The operation rejects excessive curvature, bends over 90°, rotations over 0.35 rad and profiles that would fold inward.

[SwingCapTests](../tests/mechanics/swing_cap_test.omg) check straight, reflected and offset levers, impose a gap against the polygon edges at three positions and reject an undersized stationary opening.
