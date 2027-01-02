# Reference geometry

[Geometry map](../README.md) · [Local profile gates](../../design/metrology/README.md) · [Tests](../../design/tests/qualification/profile_gate_test.omg)

| Task | Entry | Scope |
| --- | --- | --- |
| Separate a source sheet from generated stock | [paired_surface.inspect](#verify-a-paired-surface-layout) | Exact reversed triangle correspondence and complete boundary stitches |
| Check two sources before fitting | [agreement.compare](#check-whether-two-measurement-sets-can-agree) | Minimum simultaneous peak and RMS errors at identical stations |
| Suggest a bounded change from measured sections | [adjustment.omg](adjustment.omg) | Stream weighted observations for up to 32 CAD parameters |
| Inspect STL or KiCad input | [ref_extract.omg](ref_extract.omg) | Bounds, slices, contours and PCB edge extraction |
| Compare two STL files | [ref_diff.omg](ref_diff.omg) | Area sampling, surface distance and raster silhouettes |
| Follow STL comparison internals | [mesh_source.omg](mesh_source.omg), [sampling.omg](sampling.omg), [distance.omg](distance.omg), [silhouette.omg](silhouette.omg), [numeric.omg](numeric.omg) | Import, sample, search, project and format numerical data |
| Locate a registered witness in 3D | [proximity.inspect](../solid_kernel/relations/README.md#measure-a-point-against-a-surface) | Shortest triangle distance, witness, normal and optional material sign |
| Probe finished kernel triangles | [section_profile.omg](section_profile.omg) | Orthographic extremum or intersection at one fixed station |
| Measure a steep wall from inside an opening | [section_profile.first_forward](section_profile.omg) | Nearest nonnegative intersection along the frame normal |
| Find both lips and obstructions through a slot | [section_profile.opening](#measure-a-clear-opening-through-a-part) | Common clear interval at a fixed X or across a finite strip |
| Sample a regular section efficiently | [section_profile.fixed_column](#sample-a-column-once) | Multiple fixed stations with source triangles and explicit coverage |
| Inspect both lips of a split | [joint.inspect](joint.omg) | Signed gaps, turns in plan and changes of inclination for each lip and the midpoint |
| Compare tilt and local curvature at the same material point | [ring.patch and ring.deviation](#compare-two-surface-patches) | Signed offset and sag difference in mm, normal angle in degrees |
| Compare the signed rates of normal change | [ring.curvature](ring.omg) | Principal rates and skew in inverse millimetres |
| Infer a hole or boss centre and radius from measured sections | [circle.fit and circle.bore](#fit-a-circular-section) | Fit, spread and deviations at corresponding stations |
| Separate draft error from a displaced section | [line.fit and line.against](#compare-a-section-with-a-straight-datum) | Slope, projected RMS and signed peak at a fixed station |
| Fit a local mounting plane around an opening | [ring.fit](ring.omg) | Height, slopes and residuals in the assembly fixture |
| Check a circular junction and its tessellation | [revolved.inspect](#check-an-intentional-turn-around-a-circle) | Arc coverage, radial deviation, face angles, turn error and source triangles |
| Find a rim inside a transverse band | [section_profile.band](section_profile.omg) | Extremum on the cut between two inclusive limits |
| Follow entering or leaving surfaces | [section_profile.oriented_column](section_profile.omg) | Sample one winding of a fixed section above a local height cutoff |
| Check the position and sharpness of a rim, depression or ridge | [chord.omg](chord.omg) | Compare heights and signed rise over a fixed chord on the finished triangles |
| Measure the steepest approach to a feature | [chord.steepest](#measure-the-steepest-approach) | Signed secant angle, centre, vertical change and separation from the next sample |
| Locate the strongest bend in a section | [chord.locate](#locate-a-moving-ridge-or-hollow) | Peak station, signed rise and margin over the next candidate |
| Measure how abruptly a section drops | [section_profile.peak_drop](section_profile.omg) | Largest sampled fall over a fixed span and its fraction of the full drop |
| Compare local curves | [profile_diff.omg](profile_diff.omg) | Signed point-to-segment distances in both directions, displacement, RMS and change in turning angle |

## Verify a paired surface layout

A thickening step may append an offset sheet and rim to a reference. A probe on the combined mesh can hit the added material. Use [paired_surface.inspect](paired_surface.omg) when the construction history predicts this layout. Keep the full mesh for clearance checks.

Pass the exact corner keys in original triangle order, three `u64` values per triangle. Validate source indices before expanding them. Equal keys must mean the same position and vice versa. A packed integer XYZ triple works for a quantized source. Ignore differences in normals or crease-split vertex slots. Avoid approximate welding or a lossy hash.

Supply a `Hypothesis` with `source_triangles` T and `position_pairs` P. Provide mutable `Entry` scratch for two keys per position pair and one record per distinct source edge. For valid hypotheses 2P + 3T entries suffice. Leave extra space for faster probing. The routine clears and reuses the scratch.

The first T triangles must pair with the next T in order, changing the corner order from (0, 1, 2) to (0, 2, 1). The two sheets must have disjoint sets of positions in one-to-one correspondence. For each directed source edge (u, v) used exactly once, the remainder must contain one stitch (u, u′, v), (v, u′, v′) where primes identify the paired positions. Stitch order can vary.

Require `verified` before using `source`, `backing` or `rim`. Each range gives a zero-based first triangle and count. A mismatch, collapsed triangle edge or exhausted scratch withholds all ranges. The result establishes consistency with the supplied layout. It cannot identify physical provenance, guarantee an exterior, or certify a solid. Count source edges with more than two incident triangles in `overfull_edges`. Even zero leaves winding, intersections and wall thickness to separate checks.

Run the [layout tests](../tests/mechanics/paired_surface_test.omg) with `omega build --offline --compare-tests --group PairedSurfaceTests::run source/geometry/build.omg`.

## Check whether two measurement sets can agree

Pass equally long, nonempty arrays of **registered** scalar readings in millimetres to [agreement.compare](agreement.omg). Match station, direction, datum and units first. Use the same strictly positive peak and RMS limits for both sources. Check `valid` before using any field. Missing or nonfinite readings invalidate the comparison. Do not substitute a nearest point for an absent crossing.

The triangle inequality bounds the larger of the two residual norms below by half the norm of the difference. The pointwise midpoint attains both bounds for unrestricted readings. The routine reports these minima, the first index of the largest discrepancy and the number of stations at which the minimum peak error reaches or exceeds the limit. A distributed error can violate the RMS budget even when every individual interval overlaps. Both limits are strict.

An incompatible pair proves that no design can meet both sets at those tolerances. Inspect the two originals, registrations and processing histories. A compatible pair only establishes that numerical readings could fit. A continuous surface, mold or moving assembly may impose stronger restrictions. Keep the two comparisons with the finished part separate. See [symmetric, tied and incomplete examples](../tests/mechanics/section_profile_test.omg).

## Local coordinates

Give `outermost` an orthonormal right-handed frame in millimetres. Its station follows `x_dir`, the transverse dimension follows `y_dir` and the measured height increases along `normal`. In silhouette mode the algorithm checks all edges crossing the station and takes the greatest height over the full transverse span. In section mode the transverse coordinate is zero. It intersects that ray with the triangles. Recover a surface point with `frame_point(frame, u, hit.transverse, hit.height)`.

Use a closed verified solid and its live vertex and triangle counts. The sampler consumes consecutive half-edge triples. Invalid indices, nonfinite vertices, zero-area triangles and invalid frames invalidate the query. A valid query can miss. Preserve that distinction when recording a bore, gap or absent surface. An outermost intersection cannot establish thickness or identify an undercut. Probe from other directions or use a closed section loop when needed.

## Measure a clear opening through a part

Call [section_profile.opening](section_profile.omg) with the mesh, frame,
X station and a Y coordinate expected to lie in air. The sight line runs
along the frame normal. The routine projects the intersection of each
triangle with the section onto Y. It keeps the nearest material below and
above the witness, including grazing contact, faces parallel to the sight
line and obstructions behind the front lip. It uses one pass and constant
storage.

Require `valid && bounded` before reading `low`, `high` or their triangle
indices. The clear length is `high - low`. A valid blocked result gives
the first `blocker` triangle in mesh order. A valid result with neither flag
means the projection is open on at least one side. Invalid geometry
anywhere in the input invalidates the whole result.

For a rectangular gauge use `section_profile.clear_strip` with left and
right X in place of a single station. It clips every projected triangle
to that closed strip and returns the common clear Y interval around the
witness. A wafer hidden between two clear sample lines can block the
whole strip. A single corner touching the witness counts. A reversed
range fails. Equal endpoints give the original single section.

For a lower estimate of projected open area, tile the region with
nonoverlapping strips and sum `(right - left) * (high - low)` for valid
bounded openings. Use zero area for a blocked strip. Investigate invalid
or unbounded strips. Allow for numeric precision and profile tolerance.
Each rectangle must clear everywhere across its width, so curved lips
can exclude usable area. Compare finer partitions to measure this loss.
This measures geometric line of sight. Flow and cooling also depend on
pressure, restriction along the path and conditions outside the part.

Place the witness using independent datums. Compare each limit separately.
A slot can have the right length and still be displaced. Test several
stations across its width and check the webs separately. For a finite
gauge, check the swept volume as well. The projection includes the entire
supplied mesh, so include other parts only when they should obstruct the
sight line.

## Read the nearest wall

Use `section_profile.first_forward` when a height field crosses a steep return. Place the origin in clear space and aim the frame normal toward the return. Supply the station along `x_dir`. The ray starts at local `(station, 0, 0)`. A hit reports distance along the normal and the index of the first triangle at that distance. Faces behind the origin and edge-on triangles do not count. A crossing at the origin has zero distance.

Check `valid` for mesh and frame errors, then `found` for coverage. Both windings count. Open reference sheets need no closure. Check the hit position against the feature bounds, since a ray through a hole can reach a more distant wall. Compare with `outermost(..., false)` for the highest intersection on the full line. See the [stacked sheet test](../tests/mechanics/section_profile_test.omg).

## Sample a column once

Use [fixed_column](section_profile.omg) to inspect a grip slope, sharp break or run of material at equally spaced positions along local X. Each entry is the highest intersection at local Y = 0. The first entry corresponds to `start` and successive entries advance by the signed, nonzero `pitch`. Supply 1–65,536 hits in caller-owned storage. The sampler transforms each triangle once and preserves the face order used by `outermost(..., false)`. It needs no triangle scratch buffer.

Reject the entire column if `valid` is false. Invalid frames, coincident stations and malformed triangles anywhere in the mesh invalidate the result. A valid result can contain holes. Read `missing` and inspect each hit’s `found` and `triangle` before using its height. Require `complete` when the full span should be solid. Feed those hits directly to [the drop test](section_profile.omg) or [the bend locator](chord.omg). To follow only entering or leaving surfaces use `oriented_column`.

## Inspect a parting line

A constant gap can follow a kink. Two opposite bends can also cancel in the midpoint. Check both lips in addition to clearance.

1. In one rigid frame, take a continuous run of 3–65,536 [pairs](joint.omg). Use equal increasing station spacing along `u` in mm. Record the transverse position `v` on the traced curve. Probe the upper and lower surfaces in opposite directions at that same location. Express both heights in the same positive direction. Mark a pair observed only when both probes hit. Separate runs at intentional corners.
2. Use `inspect(rows, radius)` with a positive half-span in station intervals. Require `valid`. Missing samples, repeated or irregular stations and a span that cannot fit invalidate the run. Choose pitch and span before comparing two parts. Hold the physical half-span constant when varying the sampling density.
3. Read the signed minimum and maximum gaps and their indices. A negative gap reports overlap along the probe. Read the worst plan turn and the change of inclination of the upper, lower and midpoint curves. Angles are absolute degrees at the reported interior indices. Each inclination uses the chord length in plan, so a bending outline alone does not steepen the slope. These are sampled, projected measurements. Check wall stock, tooling and the assembled fit separately.

[Tests](../tests/mechanics/section_profile_test.omg) include a kink with a constant gap, opposing bends that cross and a sloping joint following an angled path.

## Compare a section with a straight datum

Use [line.against](line.omg) with a point and slope from the registered drawing or reference section. Supply positions in millimetres as `(station, reading)` pairs. The error is the measured reading minus the predicted reading at the same station. Positive values indicate excess on the reading axis. The first largest absolute error sets `worst` and `signed_peak_mm`. Check `valid` before using any field.

Use `line.fit` separately to estimate the slope in the candidate. It centres the stations, weights each reading equally and minimises squared error along the reading axis. It requires at least two distinct stations. A fixed datum accepts one or more readings. Neither operation establishes coverage. Require all intended stations before comparing. A straight part at the wrong offset can have zero fitted RMS and fail the datum check.

Use [line.bow](line.omg) to estimate centre rise after accounting for slope. Supply a centre station and a positive half-span in millimetres. The reading at offset `dx` is modelled by `anchor.y + slope * dx − rise_mm * (dx / half_span_mm)²`. A positive rise places the centre above the chord. The fit uses all points, including repeated stations with their original weight. The [least-squares solver](adjustment.omg) requires three independent columns and the observations must cover both endpoints. Check RMS, peak and the station of the worst residual as well as the fitted rise. A shallow arch can coexist with an abrupt local defect.

## Fit a circular section

To measure an internal wall directly on finished triangles, build a [sight index](../solid_kernel/relations/sight.omg) once. Call [circle.bore](circle.omg) with those same facets, leaves, nodes and tree. Set a rigid frame at an independently surveyed point in the void. Supply a positive search radius in mm and a buffer of 4–4096 points. The buffer size sets the number of equally spaced rays in the transverse plane, starting on the frame X axis. Avoid planes on a ledge and use multiple depths.

Check both `valid` and `fit.valid`. The former checks inputs and traversal. A missing ray or an outward-facing first hit prevents a fit. Read `missing` and `reversed` before trusting a result. A valid fit gives local XY readings in the buffer, a centre in that frame and the same centre in world coordinates in `world`. Compare the centre against the survey and other depths. Check the radius, spread and peak deviation independently. A polygonal hole reads slightly small between its vertices. A fitted wall by itself establishes neither continuity nor insertion clearance. Use [continuous gauges](../../design/assembly/README.md#counterbore) on the closed body for those checks.

Give [circle.fit](circle.omg) at least three noncollinear points in the same 2D frame, in mm. A split opening can supply one point from each half at each lateral station. Register the halves before fitting and reject missing hits. For a row of openings, fit each one separately. Compare centre displacement, radius and residuals against the board and the mating part before moving either.

The fit minimizes the sum of squared differences of **squared** radii using centred coordinates. It then measures each actual radial error in mm, reporting the RMS, absolute peak and zero-based worst index. Each point carries the same weight. Repeating a station increases its influence. The algebraic fit can bias an incomplete noisy arc. Reserve separate stations for checking the proposed solid.

Use [circle.compare](circle.omg) for two registered rims sampled at **the same stations, in the same order**. It rejects unequal counts or invalid fits. Check both spreads and radial residuals. `centre_shift_mm` is unsigned and `radius_change_mm` is actual minus reference. Their sum after taking the absolute radius change gives `fitted_gap_mm`, the greatest distance between the two ideal circumferences at matching angles.

Keep a separate budget for `station_rms_mm` and `station_peak_mm`. These measure paired Euclidean distances before fitting. Inspect the input pair at zero-based `worst`. Near a tangent, even a small change in radius can move a crossing substantially. A wrongly ordered sector can pass the fitted comparison with zero error. Callers supply the registration, correspondence and tolerances. Neither estimate bounds the unsampled surface.

Require `valid`. `spread` is four times the determinant of the centred scatter matrix divided by its squared trace. It approaches zero for a line and reaches one for equal variance in every direction. Nearly singular systems fail at a determinant-to-squared-trace ratio of 10⁻¹². The numerical singularity check cannot establish adequate arc coverage. Inspect the station distribution and the sensitivity to removing a sector. [Tests](../tests/mechanics/section_profile_test.omg) cover a translated circle, a partial arc, oval data and a line.

## Check an intentional turn around a circle

Use [revolved.inspect](revolved.omg) to ask whether an edge follows the
declared intersection of two turned surfaces. A plane, cone or cylinder
has a straight generating section. Fit the section to independent data
or read it from the drawing. For a circular fit use [circle.fit](circle.omg)
on registered samples and retain its residuals separately.

Supply a rigid station frame with its origin at the circle centre and
its normal along the revolution axis. Give the two signed tangent angles
in radians, from increasing radius toward the axis, for the inside and
outside sections. A horizontal section is zero. Angles around the circle
increase from the frame's X to Y direction. Use a sweep of `TAU` for a
closed circle. For a trimmed arc, supply its start, sweep and permissible
distance to each nominal endpoint.

Pass vertices in mm, three half-edge start indices per triangle, active
counts and one `Link` scratch record per candidate chord. Endpoints inside
both the radial and station-plane limits select candidate edges. Each
must have exactly two triangles with opposite traversal and matching
endpoint positions. Equivalent indices and different triangle ordering
are supported. No spatial welding closes gaps. Insufficient space,
invalid spans, degenerate triangles and duplicate directed edges
invalidate the survey. Require `valid && complete && passed`.

- The worst radial departure includes the closest point inside each
  segment. Looking only at the vertices would miss coarse polygons.
- For a chord whose supporting line lies at distance `kR` from the
  axis, the section angle `a` projects to `atan2(sin(a), k*cos(a))`.
  This uses the actual chord and applies when the ends have been
  clipped. It accommodates unequal angular steps.
- Both the corrected turn and each signed face direction must meet
  `angle_rad`. The report identifies the source triangle pairs at
  the largest radial departure and largest angular error separately.

Keep the raw facet review. A high rise can span an intentional corner,
and a low one can miss the wrong radius. This local test cannot establish
wall stock or design intent without an independent section.
Run the [controls](../tests/mechanics/revolved_test.omg) with
`omega build --offline --compare-tests --group RevolvedTests::run source/geometry/build.omg`.

## Fit a circular land

Use [ring.fit](ring.omg) when a part must follow a finished rim. Center a rigid frame on the opening with its normal pointing out. Choose a positive radius on uninterrupted material. From 4 to 256 evenly spaced rays sample the outermost height, starting on the frame X axis and advancing toward its Y axis. A missing ray invalidates the whole fit.

The least-squares plane gives height in millimetres at the frame origin plus `slope_x * x + slope_y * y`. Height follows the normal. Both slopes are dimensionless. Inspect `rms_mm`, `peak_mm` and the zero-based `worst` station before relying on the plane. A complete set of rays can still cross a bevel or a step. Check the finished mating faces separately, especially when the contact and exposed surfaces use different datums.

Use [ring.alignment](ring.omg) to check two finished surfaces independently of the fit. Measure each surface at both ends of a centered span on the same axis. The rim span must cover the land span. `rise_error_mm` compares the two rises at the width of the land. `minus_gap_mm` and `plus_gap_mm` are the signed land heights above the interpolated rim at those endpoints. A translated cap can have zero rise error while both gaps are negative. Reject a missing measurement or extrapolation. [Regression tests](../tests/mechanics/section_profile_test.omg) include both cases.

## Compare two surface patches

At the same origin and in the same rigid frame on each mesh, use
[`ring.patch`](ring.omg) with a common radius in millimetres and sample
count. Place the ring on continuous material. Every station and the centre
must hit. A patch spanning an opening, seam or different buried surface
can give misleading results even if every ray hits material.

Call `ring.deviation(reference, candidate)` and check `valid`.
`offset_mm` measures candidate minus reference at the centre, positive
outward. `tilt_deg` measures the angle between the two fitted outward
normals. `sag_error_mm` compares centre height relative to the mean
height of the surrounding ring. Check both plane residuals too. A close
point can lie on a false ledge. A tilt can cancel out around a sharp
ridge. Use several locations across each transition and keep the
physical probe radius fixed between tessellations.

### Compare principal curvatures

Use [ring.curvature](ring.omg) to estimate how quickly the unit
normal turns along a surface. Supply a rigid frame at the centre and
3 to 256 neighbouring frames in the same millimetre coordinates.
Each origin is a surface hit and each normal points to the same
side of the sheet. For geometry comparisons, fit these directions
from ring samples of equal physical radius. Stored mesh normals
can include shading adjustments. Measure them separately.

Require `valid`. A reversed or orthogonal normal, coincident
projection onto the centre, malformed frame or nearly collinear
footprint invalidates the estimate. The fit relates tangent-plane
displacements to projected normal differences by least squares.
Its symmetric part gives `xx_per_mm`, `xy_per_mm` and `yy_per_mm`
in the centre frame. The larger and smaller signed eigenvalues
are `major_per_mm` and `minor_per_mm`. An outward sphere of radius R
gives +1/R on both axes. The skew component records the departure
from symmetry. Report it alongside the footprint size, spacings
and any changes in sampling scale. This is a local estimate.

## Inspect a band

Call [`section_profile.band`](section_profile.omg) with the frame and station from `outermost`, replacing the final flag with lower and upper transverse limits. Use millimetres and pass the limits in increasing order. Equal limits measure a slice of zero width. The query includes tangencies and triangles coplanar with the section. A valid hit carries its original face index and transverse position.

Selecting only triangle edge crossings within the band can miss a sloped segment that runs through it. The sampler also considers intersections at both band limits. Linear height reaches its maximum at an endpoint of the clipped segment or a vertex of the clipped polygon. [Tests](../tests/mechanics/section_profile_test.omg) include two boundaries within one facet, a coplanar facet, a single vertex and invalid input.

## Trace a surface through a column

Call `oriented_column(vertices, edges, vc, tc, frame, min_height, positive, start, pitch, scratch, samples)` on an outward-wound mesh. Use the same right-handed frame and millimetres as `outermost`. Station `i` lies at `start + i * pitch` along the local X axis with transverse coordinate zero. Choose a finite, nonzero pitch of either sign.

- For rays travelling opposite `frame.normal`, use `positive=true` for entering faces and `false` for leaving faces. The greatest height along the frame normal wins independently for each winding. The minimum height is inclusive at the actual intersection, including on triangles which straddle the cutoff.
- Supply at least one `Hit` and caller-owned `HalfEdge` scratch. Allow three scratch entries per candidate triangle. Three times the source triangle count always suffices. Scratch holds temporary indices and source identifiers only. Reuse it for the other winding.
- Discard the column if the function returns false. This includes insufficient scratch, invalid geometry or a bad frame. On success a ray may still miss. Test `found` before using `height` or the original `triangle` index. Edge-on facets supply no unique intersection.

For a closed wall, require complete coverage and a strictly higher entry than exit at each station before taking their difference. Tangencies, inconsistent winding and overlapping parts can invalidate that pairing. The result measures distance along the ray. A separate closest-point or stock check is needed for minimum thickness.

## Measure a local drop

Collect `outermost` hits in equally spaced order from the high side to the low side and call `peak_drop(samples, span)`. The span counts intervals. With 21 samples at 0.2 mm spacing, a span of 5 compares the steepest 1 mm fall to the net drop over 4 mm. The caller controls spacing and direction.

- `valid` requires a positive span smaller than the sample count, valid queries and finite arithmetic. `found` requires coverage at every station. The operation never bridges a missing observation.
- `total_mm` is the first height minus the last. `peak_mm` is the largest nonnegative drop over any span, zero if no span drops. For a positive peak, the earliest maximizing pair is `samples[first]` and `samples[first + span]`.
- `has_fraction` requires a positive total. The ratio `fraction = peak_mm / total_mm` may exceed one when a section rises partway along its path. The result describes the sampled profile. It cannot bound steeper slopes between observations or establish a fillet radius.

Use `section_profile.reentry` for an ordered sequence that should only recede. It returns the largest positive recovery from any earlier minimum, with the low and high sample indices. A smooth wall and a groove may have identical endpoints. This measure distinguishes them when the samples capture the groove. Require both `valid` and `found` before using `rise_mm`. Supply at least two consecutive observations and choose the sampling interval and allowable rise for the application.

Run the [section tests](../tests/mechanics/section_profile_test.omg) with `omega build --offline --compare-tests --group SectionProfileTests::run source/geometry/build.omg`.

## Signed error

A station contains a coordinate, the reference and candidate heights there, feature bits and an observation flag. Select one feature bit per call. An inactive station separates runs, including in the nearest-segment search. A missing active observation invalidates the comparison. Scratch must cover every input station. Ignore it when `valid` is false.

Positive displacement means the candidate extends farther outward. Both directed distances use that sign. Their magnitudes are shortest distances from a sampled vertex on one curve to the other curve's segments within the same run. A triangular bump sampled against a straight line can produce a larger part-to-reference distance than the reverse. The reported peaks use absolute magnitudes.

The implementation uses caller-owned memory, at most 1,024 stations, one triangle scan per query and a quadratic search within each selected run. This is suitable for offline local checks. For large meshes use the existing whole-surface comparison for initial screening.

## Fitting independent measurements

Choose the controls that may move and scale each by a permitted trial step, for example 0.50 mm of guide movement or 0.01 rad of hinge rotation. Call `adjustment.begin` with the number of controls. Use `observe` for every station with target minus current reading and a gradient in that same order. To obtain a gradient by finite differences, independently move each control by one trial step, rebuild, and subtract the baseline reading at the same station. A weight multiplies the squared error. Missing or invalid sections must invalidate the fit. Never insert a zero reading for a missed ray.

`propose` uses Givens rotations and triangular back substitution. It rejects missing or nearly dependent directions by the ratio of diagonal pivots. This ratio is a rank screen, not a condition number. Multiplying each returned step by the corresponding control scale yields the trial change. If any step would exceed its bound, all changes shrink by the same factor. The predicted cost includes the unsolved part of the residual. Test each rebuilt design against independent sections, thickness, separation and assembly travel. The local estimate cannot verify a physical part.

## Local curvature at a fixed scale

Use [chord.measure](chord.omg) with a section frame, a station and a positive half-span in millimetres. Choose the span from the physical width of the feature. The result keeps the three triangle witnesses. Its signed rise is the height of the centre above the mean of its two neighbours. A linear tilt cancels. A broad hill can match the height of a sharper rim and still miss its rise.

Zero-initialize a `Survey`, then call `compare` for every target, even if a ray falls through a hole. Require `errors(..., expected).complete` before using the RMS or peak errors. The survey records zero-based worst indices. A negative target describes a depression. Reversed curvature produces a negative ratio. Targets within 1e-9 mm of zero contribute only to absolute errors. Check `fractions` before interpreting `minimum_fraction`. See [the sloping chord example](../tests/mechanics/section_profile_test.omg).

This is a three-point section test. It cannot infer a fillet radius, certify stock or exclude folds between the rays.

## Locate a moving ridge or hollow

For each uniformly sampled section, call [chord.locate](chord.omg) with a half-span in sample intervals and `ridge=true` for positive rise or `false` for a hollow. At 0.125 mm pitch, 57 samples and a radius of 16 intervals evaluate 25 centres over a 3 mm search using a 4 mm chord. Compare both curves in the same frame. Record the two locations separately from the rise at the drawing station.

- Require `valid` and `found` for an uninterrupted, finite section. A missing observation anywhere invalidates coverage, even if the apparent peak is far from that gap.
- An `interior` result has the requested sign and room for another centre on either side. A maximum at the boundary needs a wider search. A complete flat row has zero rise and no interior peak.
- `lead_mm` measures the advantage of the winning rise over the next best or zero. Ties retain the first index and have zero lead. Compare lead with measurement uncertainty before interpreting an offset. With a trustworthy peak, its coordinate is `start_mm + index * pitch_mm`. The index alone gives no sub-sample precision.

See the [moving ridge, tied hollows and missing hit tests](../tests/mechanics/section_profile_test.omg). Always retain the fixed-location signed reading. A perfectly sharp ridge can still sit in the wrong place.

## Measure the steepest approach

A rim can reach the expected height while the approach is too shallow. On a registered section, call [chord.steepest](chord.omg) with a positive pitch in millimetres, a radius in sample intervals and a direction. For example, a 0.125 mm pitch with radius 4 measures the signed slope across 1 mm at each centre. Keep that length and the window fixed across parts and references.

The uphill search picks the greatest height change from left to right. The downhill search picks the least. Both return signed values, so an entirely descending run still gives a negative uphill angle. Require `valid` and `found`. A missing hit anywhere interrupts coverage. The first tied centre wins and `lead_mm` is the absolute difference in vertical change between the best two chords. If `interior` is false, the extreme is at a boundary. Widen the measured window before claiming a local maximum. Compare the [fixed height and bend](#locate-a-moving-ridge-or-hollow) separately.

## Compare two fitted profiles

Use [profile_diff.paired](profile_diff.omg) when repeated features follow
a common design. Each input contains a measured reference height and an
actual height at every station. Express heights with the same positive
direction. Mirror the coordinates first for opposite hands. Both arrays
must have identical station coordinates and the same selected rows.
The [profile comparison](profile_diff.omg) rules for coverage, spacing,
masks and minimum run length still apply. Any missing selected point
invalidates the result. This operation takes linear time and no scratch.

For signed errors e₁ and e₂, the common error is (e₁ + e₂) / 2.
The differential error is (e₁ − e₂) / 2. The sum of their squared RMS
values equals the mean squared error across both profiles. Inspect the
first signed peak of each in the input arrays using the zero-based
indices. Swapping hands reverses the differential sign.

- A shared height adjustment can reduce the common error. Check board
  and control datums before moving a surface.
- The differential error includes both deliberate and unwanted
  asymmetry. Inspect the target and actual half-gap RMS separately.
  If the manufactured shape is symmetric, target disagreement alone
  produces differential error. A pair of asymmetric parts may match
  both targets exactly.
- A small mean can hide errors of opposite sign. Keep the [individual
  profile limits and shared target checks](../../design/metrology/README.md)
  and inspect each trace. This diagnostic never estimates registration
  or grants a pass.

See [coverage and sign tests](../tests/mechanics/section_profile_test.omg).
