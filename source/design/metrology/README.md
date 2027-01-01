# Metrology

[Design map](../README.md) · [Geometry reference](../../geometry/reference/README.md) · [Qualification reports](../qualification/README.md)

| Task | Implementation |
| --- | --- |
| Compare signed local sections and projected profiles | [profile_gate.omg](profile_gate.omg) |
| Trace an uninterrupted height change to a side wall | [step_reach.omg](step_reach.omg) |
| Test a cutout or recess | [opening_gate.omg](opening_gate.omg), [groove_gate.omg](groove_gate.omg), [geom2d.omg](geom2d.omg) |
| Audit different regions of a mesh | [stratified_probe.omg](stratified_probe.omg) |
| Verify exported geometry | [readback.omg](readback.omg) |
| Combine measured and unverified evidence | [verdict.omg](verdict.omg) |

## A local profile contract

Register the reference and candidate to the same physical datums before measurement. Choose fixed section planes, feature masks, pitch and limits before evaluating the candidate. Retain provenance and registration uncertainty. A historical reconstruction can reveal regressions but cannot replace a traceable measurement.

Call `profile_gate.evaluate` with paired stations, a feature's `Limits`, a starting code and an error buffer. Use strictly increasing stations. Each selected run requires at least three observations and sufficient sampling density. Declare the required count explicitly so that trimming off a missing end cannot silently satisfy the gate. Split off designed openings with mask bits. Leave unexpected missing data marked unobserved.

| Code offset | Measurement | Comparison |
| --- | --- | --- |
| 0 | Smallest signed displacement | At least the lower limit in mm |
| 1 | Largest signed displacement | At most the upper limit in mm |
| 2 | RMS displacement over equally weighted selected stations | At most the RMS limit in mm |
| 3 | Peak distance from reference vertices to part segments | At most the nearest-distance limit in mm |
| 4 | Peak distance in the other direction | Same limit |
| 5 | Peak absolute change in signed turn | At most the turn limit in degrees |

Turn is the difference between the two adjacent tangent angles. This discrete integrated curvature depends on pitch. Compare the same stations at each revision. A sharp break displaced one station can cause large differences on both sides even with small overall RMS. Inspect the local signed errors before fairing a feature.

A sampled violation yields a failure. An in-limit sample remains unknown with `sampled_pass` set. Invalid masks, bad dimensions, malformed spacing, insufficient capacity or missing observations remain unknown with that flag clear. Only use point errors when `stats.valid` is true. These comparisons cannot bound unsampled regions.

## Continuous step reach

Use [step_reach.evaluate](step_reach.omg) on the finished triangular surface. Provide vertices and three half-edge start indices per face. The inspector ignores face tags, normals and pairing. A separate solid audit should establish watertightness and adjacency.

1. Register a right-handed frame with X pointing toward the intended rim, Y across the step and the normal pointing out of the part. Express all distances in millimetres.
2. Declare a path of at least two `Station` values. Each supplies increasing X (`u_mm`), a deck Y and a foot Y (`deck_v_mm`, `foot_v_mm`) and a positive `min_drop_mm`. The polylines may turn and change spacing. The deck and foot must stay in the same order. Choose spacing and minima from independent design requirements. A wide spacing can admit a gentle slope.
3. Specify the maximum distance from uninterrupted reach to the side, including any intended rollover. The inspector measures the most positive X anywhere on the triangle mesh at the final midpoint Y. Supply only the part under inspection. Other parts at that station can shift the measured rim.

For each span, the inspector intersects all triangles with both vertical rail planes. Projected cut endpoints and crossings partition X into intervals on which each visible height is affine. The inspector checks both one-sided limits of the outermost deck height minus the outermost foot height against the interpolated minimum. Solving for threshold crossings locates partial failures between knots. A point of tangency alone cannot support an interval.

| Result | Interpretation |
| --- | --- |
| `valid` | Mesh, frame, path, rim projection and work limits permitted evaluation. Invalid leaves the requirement unresolved. |
| `covered` | Both rails had support over every interval. Unsupported widths count as gaps. |
| `worst_margin_mm` | Smallest drop minus its required minimum. Read the point, deck and foot face indices, drop and requirement only with full coverage. |
| `first_bad_u_mm` | First interrupted X or final X for an intact trace. Later recovery cannot extend this reach. |
| `max_gap_mm` | Longest interrupted width along X. Any interruption fails. |
| `rim_gap_mm` | Projected rim X minus uninterrupted reach. The value must lie between zero and the declared allowance. |
| `passed` | Both rails are continuously supported, the drop holds and the rim lies within reach. |

The computation uses f64 in a bounded local frame (±1,000,000 mm). Allow at least 0.000001 mm between consecutive X coordinates and between the two Y coordinates at each knot. Limits are 4,096 knots, 512 cut segments across both rails per span and 4,096 event intervals per span. Split a complex span with an interpolated knot to reduce working storage. The bound concerns the two declared polylines on the mesh. Use separate checks for adjacent faces, position between rails, sharpness, surface fidelity and physical measurement uncertainty.

## Verification

Run from the Fabrica root with the project's Omega toolchain.

```sh
omega build --offline --build-dir build/profiles --compare-tests --group ProfileGateTests::run --psi-work-budget 50000000 source/design/build.omg
omega build --offline --build-dir build/reach --compare-tests --group StepReachTests::run --psi-work-budget 150000000 source/design/build.omg
```

The [tests](../tests/qualification/profile_gate_test.omg) cover ray and silhouette sampling, a signed triangular witness in both directions, a removed corner, split masks and invalid input.
The [step tests](../tests/qualification/step_reach_test.omg) cover inward fade, a moved rim, a 0.015625 mm interruption between stations, intersecting surfaces, absent support and malformed inputs.
