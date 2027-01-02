# Metrology

[Design map](../README.md) · [Geometry reference](../../geometry/reference/README.md) · [Qualification reports](../qualification/README.md)

| Task | Implementation |
| --- | --- |
| Register sections to parallel features and planar anchors | [Datums](../datum/README.md) |
| Compare signed local sections and projected profiles | [profile_gate.omg](profile_gate.omg) |
| Measure pitch, width and intervening material in a row of openings | [opening_row.omg](opening_row.omg) |
| Trace an uninterrupted height change to a side wall | [step_reach.omg](step_reach.omg) |
| Test a cutout or recess | [opening_gate.omg](opening_gate.omg), [groove_gate.omg](groove_gate.omg), [geom2d.omg](geom2d.omg) |
| Check line of sight to an interior face | [cover.omg](cover.omg) |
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

## Check two targets before fitting a shared profile

Use [profile_gate.common_profile](profile_gate.omg) when a design demands
the same heights at corresponding stations, for example mirror halves
or repeated ribs. Register the observations once, put both in the same
coordinate and normal convention, and reverse the station order of a
reflected profile where necessary. Store target A in `reference` and
target B in `actual`. Mark a row observed only when both are present.
Supply one [sampling contract](#a-local-profile-contract) with equal
positive and negative displacement allowances. Set the minimum to the
expected selected count. Check `valid` before reading any field.

For a shared height h and targets a and b, at least one absolute error
reaches |a − b| / 2. The midpoint reaches this lower bound. For equal
weights, the average of the two squared errors is
`(h - (a+b)/2)² + ((a-b)/2)²`. Consequently the best achievable
worst-profile RMS is half the RMS of the differences. The same
pointwise midpoints achieve both optima if each height is free.

- `peak_floor_mm` is the largest half-gap. `disjoint` counts pairs
  whose allowed height intervals miss one another. Touching is allowed.
- `rms_floor_mm` checks the shared RMS limit independently. Equal
  positive and negative differences still contribute.
- `turn_bound_deg` is half the largest difference in signed turn.
  The two turns must each lie within the tolerance of one common turn.
  This is a necessary bound. Adjacent turns share heights, and a
  midpoint profile need not meet their angle limits.
- `worst_index` and `worst_turn_index` are the first limiting input
  indices, including any skipped rows in the numbering. Inspect
  `delta_mm` and `delta_turn_deg` in the error buffer for the signed
  differences. Respect `active` and `has_turn`.

A conflict identifies inconsistent demands under the assumed frame and
shared shape. Check registration, intentional asymmetry and instrument
uncertainty before changing the part. Preserve the original measurements
and [evaluate](profile_gate.omg) the candidate independently against
each one. The diagnostic does not test nearest-segment distances, draft,
continuity between stations or traceability, and never grants release.
Run the [boundary and missing-data tests](../tests/qualification/profile_gate_test.omg)
with `omega build --offline --compare-tests --group ProfileGateTests::run source/design/build.omg`.

## Rows of openings

Use [opening_row.measure](opening_row.omg) to inspect a comb, vent row or connector strip. Intersect a line of sight with the finished part at ordered stations. Begin and end the trace in material. Include each station, even an undecidable one. Supply the station in millimetres and either `MATERIAL`, `AIR` or zero for unknown. Up to 1,048,576 stations are supported within ±1,000,000 mm.

Provide caller storage for one `Opening` per uninterrupted run of air and a positive maximum sample step. The last material and first air samples bracket the leading edge. The last air and next material samples bracket the trailing edge. Each result records both limiting centres, width bounds and the confirmed material span before it. This span is zero for the first opening. A repeated, nonfinite, unknown or excessively spaced station invalidates the measurement. So does an unclosed opening or a short result buffer. Discard partial output on failure. An exactly full buffer is valid when all openings fit.

Pass the reading and its original storage to `opening_row.inspect`. The required count is positive. Each centre bracket must lie within the allowed deviation from the first position plus the pitch times the zero-based index. Require both width bounds to fit and each intervening web to meet the minimum. Inspect `Measurement.sample` for a bad station or `Result.index` for the first failing opening. Summary extrema on failure only cover inspected openings.

These intervals assume a single transition in each adjacent pair with different states and no hidden feature between equal states. They cannot rule out a narrower break than the sampling interval or prove that a passage continues through the part. Use additional sections or a swept gauge for those questions. See the [bounded and failing examples](../tests/qualification/opening_row_test.omg).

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

## Trace a return along a side wall

Use [step_reach.turn](step_reach.omg) when X follows the side and Y crosses the return. Keep `deck_v_mm` and `foot_v_mm` in the new frame. The inspector adds an inboard rail at `2 × deck_v_mm − foot_v_mm`. The two adjacent intervals therefore have equal width at each X. In addition to the declared minimum drop, require a positive increase in drop over the inboard slope.

```text
drop = deck height − foot height
bend = drop − (inboard height − deck height)
```

A uniform transverse tilt contributes zero bend. This signed second difference is in millimetres and depends on rail spacing. Choose the spacing and minimum from the feature requirements. Use an angular or adjacency check for a specified crease.

`turn` evaluates both inequalities continuously and splits intervals where the limiting inequality switches. The longest interruption and first interrupted X include either cause and any missing rail. Read `bend.minimum_mm`, its location and three face IDs with valid, complete coverage. The minimum bend may occur away from the worst drop. For a return the terminal rim is perpendicular to the sweep. `rim_u_mm` gives support along the signed deck-to-foot direction, and `rim_gap_mm` measures the distance from the terminal midpoint to that support. A negative distance or excessive remaining width fails.

## Verification

Run from the Fabrica root with the project's Omega toolchain.

```sh
omega build --offline --build-dir build/profiles --compare-tests --group ProfileGateTests::run --psi-work-budget 50000000 source/design/build.omg
omega build --offline --build-dir build/reach --compare-tests --group StepReachTests::run --psi-work-budget 150000000 source/design/build.omg
```

The [tests](../tests/qualification/profile_gate_test.omg) cover ray and silhouette sampling, a signed triangular witness in both directions, a removed corner, split masks and invalid input.
The [step tests](../tests/qualification/step_reach_test.omg) cover inward fade, a moved rim, a 0.015625 mm interruption between stations, intersecting surfaces, absent support and malformed inputs. The return tests cover a tilted surface, a reversed side, a change in the limiting constraint and absent inboard support.

## Sightlines to a protected face

Use [cover.inspect](cover.omg) to complement the [whole-scene visibility scan](../README.md#read-an-assembled-scene-audit). This offline measurement takes a target parallelogram and a viewing displacement in world millimetres. Use dimensions and a placement from the protected part, independent of the proposed covering geometry. The three edges of the viewing volume must span three dimensions.

1. Supply the target's `corner`, its two full edge vectors `across` and `up`, and `to_observer` from each target point to a position outside the enclosure. Each sample traces from the observer back toward a cell centre. The grid supports 1 to 65,536 samples per patch.
2. Select permitted cover parts in `covers`. Use a disjoint protected mask in [SceneSpec](../lint/light_leak_geom.omg). Pass counts of triangles, millimetres per scene unit, transforms and the actual draw streams of the assembled mechanism. Keep transparent materials out of the cover set.
3. Require a valid result and `sampled_pass`. An allowed part must be the first hit and strictly closer than the target. Inspect `first_target_mm` and `first_failure` when the sample fails. The report separates protected hits and misses from other failures, including hits beyond the target.

A successful sample covers just those sightlines. It does not prove the presence of the protected part, full angular coverage, contact clearance or a moving seal. Check target presence in the scene scan and repeat the measurement across relevant views and mechanism poses. Each ray examines all eligible triangles. Keep this check off the frame path. Run the [coverage tests](../tests/qualification/cover_test.omg) with `omega build --offline --compare-tests --group CoverTests::run source/design/build.omg` from the repository root.
