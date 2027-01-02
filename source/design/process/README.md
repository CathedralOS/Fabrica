# Manufacturing process screens

[Design map](../README.md) · [Tests](../tests/qualification/process_test.omg) · [Evidence](../qualification/README.md)

Run the checks on final, paired [solid kernel](../../geometry/solid_kernel/core/types.omg) triangles in millimetres. All operations use caller storage or bounded local values. No printer, graphics device or CAD host is needed.

| Task | Entry point | Inspect |
| --- | --- | --- |
| Choose a process and material | [profile.omg](profile.omg) | Finished size interval, tool scale, taper and rib ratios |
| Probe a decoded loft at several stations | [sections.loft_vertical](sections.omg) | Upward or downward crossings from known positions in millimetres |
| Compare a circular return and its backing | [sections.radial](sections.omg) | Signed radial errors, RMS, peak station and first material spans |
| Measure a section | [sections.omg](sections.omg) | First two forward crossings, normal sign, triangle IDs |
| Trace one internal reflection | [optics.omg](optics.omg) | Measured entry, turning face, exit, outgoing direction and critical-angle margin |
| Evaluate a shell | [surface.omg](surface.omg) | Thinnest sampled section and point, low-draft area, obstructed pull witnesses |
| Locate straight-pull obstructions by manufacturing feature | [release.survey](release.omg) | Blocked area, projected area, opposed face labels and air gap |
| Check a moving die against an entire part | [shadow.withdraw](shadow.omg) and [screen.withdrawal](screen.omg) | Signed draft, facing and interference by source feature |
| Find overhangs between centroid rays | [shadow.inspect](shadow.omg) | Projected face-pair area, interior points and supported radii |
| Solve a sectional draft envelope | [core_draw.solve](core_draw.omg) | Minimum stock, available relief, limiting depths and conflicts |
| Inspect a thin local feature | [sections.build_index](sections.omg), [surface.localized](surface.omg) | Every selected centroid, closest parallel wall, exit ID and excluded counts |
| Check near corners and edge midpoints | [surface.corner_stencil and localized_samples](surface.omg) | Seven sections per selected face or caller-supplied locations |
| Audit opposed walls by feature pair | [surface.census](surface.omg), [screen.wall_pair](screen.omg) | All face centroids, named section minima and all other measured material |
| Measure raised lettering or a drafted rib | [surface.raised](surface.omg), [screen.relief](screen.omg) | Opposing flank widths and the backing beneath every tagged centroid |
| Check adjacent triangles | [facets.inspect](facets.omg) | Maximum turn and location in a selected region, number and length of edges |
| Measure one sheet along an axis | [sheet.inspect](sheet.omg) | Thickness range, projected mean, overlapping layers and first failed station |
| Check whether two threaded pilots can locate a board | [locator.omg](locator.omg) | Necessary diameter interval for registration and residual wall |
| Check separate pin registration and rotation at distant contacts | [registration.omg](registration.omg) | Centered and floating seating, remote displacement with tolerance bands |
| Check a screw joint | [fasteners.omg](fasteners.omg) | Measured grip, pilot and boss radii, floor, tip, net tension and thread shear |

## Check a single withdrawal direction

Use `shadow.withdraw` with the same closed mesh and buffers as
[`shadow.inspect`](shadow.omg), a nonzero direction pointing out of the
product, one manufacturing feature ID (1–2047) and the required draft in
degrees (strictly between 0 and 90). Use the same direction for all features
made by a common insert. Repeat for each ID. Only the departing faces are
filtered. All faces remain possible blockers, including untagged stock.

Check `survey.valid` first. An absent feature is invalid. `selected` counts
tagged triangles. `survey.faces` includes the entire part. `min_dot` is
the smallest **signed** cosine between the face normal and withdrawal
direction. `below_draft` counts faces below the required sine, including
reversed and numerically parallel faces. A die cannot reverse direction
for an individual surface. Check the projected overlap pairs independently.
An empty output slice still computes counts, areas and the largest witness.

Call `screen.withdrawal` to record draft failures (5208) and blocking
pairs (5209). A resolved obstruction records a failing face pair. With no
such witness, insufficient draft or unresolved overlap leaves access
unknown. Keep the whole-part pull report. This analysis only tests the
imprint faces in one direction. It cannot establish clearance of the die
body, shutoff, carrier, other slides or a complete tool motion sequence.
See [the plate fixtures](../tests/sheet_test.omg).

## Constraining a core section

Use [core_draw.solve](core_draw.omg) to investigate a positive-area
obstruction before changing the outer surface. Section the wall in a
plane containing the pull. Use one transverse direction inward, one
fixed origin for all depths, and increasing height along withdrawal.
Include every change of slope of the wall and the permitted bounds.
Reject ambiguous sections or a change of material interval. A finite
set of samples constrains only the indicated stations.

Give `Station` the measured `outside_mm` and `inside_mm`, then two
**absolute** limits on the new inner boundary, all along that same
inward coordinate.

- To preserve all existing material set `least_mm` to the existing
  inside depth, or to the outer depth plus required stock if larger.
- To allow relief, set the lower limit to outer depth plus the minimum
  sectional stock. Pin a joint by setting both limits to its current
  inside depth.
- Set `most_mm` to the nearest keep-out less clearance, or the outer
  depth plus a justified maximum stock allowance, whichever is smaller.

Use the tangent of the required draft angle as `slope`. For a 1° screen
this is approximately 0.017455. After subtracting slope times height,
the inner depth must be nondecreasing. A prefix maximum of the lower
limits gives the least permissible depth. A suffix minimum of the upper
limits gives the greatest. Each pass retains the station that controls
each bound. Both passes use linear time and one output per input.

Discard all outputs if `valid` is false. If `feasible` is false on valid
input, the lower bound from `forcing` overshoots the upper limit at
`blocked` by `deficit_mm`. This can be a local conflict at one station.
When feasible, joining successive `low_mm` values gives a minimum-stock
piecewise linear solution at the supplied resolution. `max_wall_mm` and
`max_add_mm` describe that lower envelope, while `max_cut_mm` measures
how far the current wall exceeds the **upper** envelope. Choosing
arbitrary values between the two curves can violate draft.

This is a necessary one-plane check. The sectional thickness can exceed
the true normal thickness. Oblique sections can also overstate draft.
Recheck the rebuilt three-dimensional solid for actual wall thickness,
paired faces, withdrawal, component travel and assembly clearance.
See [the analytical fixtures](../tests/core_draw_test.omg).

## Straight-pull investigation

Use `release.survey` after `surface.inspect` to localise problems. Supply the same paired mesh, pull axis and route with a nonzero draft requirement. Reserve one leaf, node and scratch hit per triangle, plus a bin for every feature index up to the largest used ID (2048 bins cover all IDs). ID zero includes untagged faces. Discard all bins on an invalid report.

Every face contributes area and draft. Parallel faces within 1e−7 of zero cosine are excluded from the pull test and counted separately. Each other centroid casts outward along the corresponding sense of the axis across the whole part. Re-entry into material counts as blocked. A first grazing or exiting hit is uncertain. Opposite crossing orientations at the same depth within 0.000001 mm can occur at a rim or a fold. The section query returns `ambiguous = true` and `valid = false`, so this result cannot supply a wall thickness, clearance or engagement witness. The two depth flags stay attached to the nearest and next crossing throughout the scan. The draw survey records an ambiguous nearest hit as uncertain and continues counting the remaining faces. If the nearest crossing is a definite obstruction, a deeper ambiguity preserves that blocker. A malformed mesh, inadequate scratch or other invalid ray still invalidates the survey. The witness records the longest blocked air gap, the two triangle indices, the source role and the obstructing feature ID and role. This distance does not specify slide travel.

Use [screen.draw](screen.omg) to retain the all-centroid obstruction count as 5106 in qualification evidence even when the stratified 5104 misses an obstruction. A blocked pair records both triangle indices. Code 5107 stays unknown when the orientation of any first hit is uncertain. Both codes stay unknown when there are no usable nonparallel samples.

Use [screen.feature_draw](screen.omg) to track a single feature independently of the whole part. Code 5207 counts the union of blocked, parallel and below-draft faces. Each face contributes at most once. The feature must exist in the same survey. An uncertain first hit with no known failures leaves the result unverified. A blocked face retains its blocker as a witness.

Use the sum of projected areas to compare revisions under the same pull direction. Both sides of a trapped gap contribute and regions can overlap in projection. The area estimates classify whole triangles by their centres. A small obstruction can still lie between probes. Inspect sections and specify the tooling split separately.

### Positive-area obstructions

For a second measurement use [shadow.inspect](shadow.omg) on the same verified, non-self-intersecting, outward-facing closed mesh. Pass the pull vector, the same scratch sizes as `release.survey` and a slice of `shadow.Pair`. The function rebuilds the index. Check `valid` first. The report keeps totals, the largest projected overlap and the widest recorded witness even when the slice is empty. To enumerate every pair require `retained == pairs` and read exactly that many records. The [factory writer](../../factory/qualification/README.md) requires this complete table.

Sweep each exit triangle along the pull. Clip its surface against the three edge planes of every candidate entry triangle extruded along the same axis. The resulting convex patch must have positive projected area and a forward entry. A shared edge alone has zero area. The vertex average gives a point on the exit face. Translate by `axis * distance_mm` to find the other face. For the first re-entry, cast an [indexed section](sections.omg) from that point. Another layer may intervene.

- `area_mm2` sums projected areas of ordered exit-to-entry pairs. A line through two material intervals contributes once. Through three intervals it contributes three times. Do not use the sum as a footprint union or compare it directly to the two-sided centroid estimate.
- `radius_mm` is the shortest projected distance from that witness to any of the six supporting triangle edges. It places an interior disk on **one** pair. Subdivision can shrink this radius without changing the material. A long distance on a microscopic disk deserves a precision check before selecting a tool change.
- `neither_centroid` means neither projected centroid lies on the other triangle. Either face may still have a centroid hit against a different face.
- Faces with absolute cosine at most 1e−7 count as parallel with their projected area reported separately. Positive-area candidates with forward ordering unresolved at 1e−6 mm, reversed ordering within the patch, area at most 1e−12 mm² or an unsupported interior point accumulate in `unresolved` and `unresolved_mm2`. These are numerical limits. No manufacturing allowance or release verdict follows from them.

Use [SheetTests](../tests/sheet_test.omg) to reproduce a 0.125 mm overhang between centroids, the corresponding edge contact, tilted and reversed pulls, near-coincident surfaces and incomplete scratch.

## Opposed wall census

Build the index once on the final mesh. Give [surface.census](surface.omg) a search distance in mm and caller-owned pairs from `surface.between`. A pair requires two exact feature IDs and roles, in either order. Each centroid casts once along its inward normal. Only the first exit counts. The opposed face must point within 30° of the ray. Choose the distance to exceed the critical process dimensions including tolerance.

- Check `valid` before reading any results. Missing and duplicate pairs, invalid index coverage, ambiguous hits or zero measurements fail the census.
- `all` reports the smallest measured section, source and exit triangles, and counts of missed, grazing and ambiguous probes. A miss within the specified range supplies no thickness.
- The sum of `pairs[i].sections.measured` and `residual.measured` equals `all.measured`. Every measurement enters exactly one group. Untagged faces and other combinations stay in the residual group.
- Use [screen.wall_pair](screen.omg) on each relevant group. Checks 5205 and 5206 apply the PA12 and ABS tolerance floors and record the closest pair. A separately declared raised feature also needs its own positive detail and backing checks. Keep the global survey.

This is a centroid census. Verify critical details between centroids and through fillets or strongly tapered walls separately.

## Raised details

Use [sections.build_index](sections.omg) on the finished solid. Pass its unchanged mesh and index to [surface.raised](surface.omg). Supply the positive detail's feature ID, role, outward draw direction and a search length large enough to cross the part. The tag must cover the top and positively drafted flanks down to the contact plane. Confirm feature survival separately. A role alone cannot identify a detail.

- **Width** is the first transverse crossing from each flank centroid. The direction projects the inward normal onto the plane perpendicular to draw. Source normals must be within 30° of that plane. Accept opposite faces of the same tagged feature within 30° of the ray direction. Other first exits count as grazing exclusions. At least one width measurement is required.
- **Backing** is measured from the lowest tagged vertex plane along the draw axis to the first inward exit beneath each tagged centroid. This common plane discounts the positive detail and gives a conservative bound on curved stock. An intervening pocket ends the measurement. A nonpositive bound fails the process screen. An exit on the detail itself, a reversed face, an ambiguous ray or a missed exit invalidates the survey.
- **Evidence** from [screen.relief](screen.omg) retains the two face indices and source point of each minimum. Code 5201 tests a caller-supplied nominal width. Codes 5202 and 5203 apply the PA12 and ABS finished tolerance floors to the backing. Code 5204 leaves supplier detail capability unverified. These independent rows preserve the global 5101–5102 survey, including witnesses on the same detail.

For a tilted land use [surface.raised_on](surface.omg) with the die's outward travel in `Relief.outward` and the land's outward normal as the last argument. Shoot along the actual draw axis. Project both the first material exit and the root plane onto the land normal for the backing measurement. This avoids subtracting the panel's inclination from its wall. The two directions must point into the same half space.

Centroid sampling can miss a narrow crest or a local void. These bounds do not certify tool release, resolution or strength. The [coupon regression](../tests/qualification/process_test.omg) varies stroke width and removes backing stock independently.

## Light guides

Use `optics.one_turn` for a point outside one clear, homogeneous solid with a known surrounding medium. Supply the finished mesh, source, incident direction and the two indices of refraction at the same wavelength. The operation follows Snell refraction at entry, specular total internal reflection at the next boundary and refraction back into the surrounding medium. Each normal comes from the intersected triangle. Rays exactly on an edge need agreeing adjacent faces. Vertex hits are unresolved.

A `GUIDED` ray also needs application-specific tests of the exit point and direction. `LEAK` means that total internal reflection was not established at the turning face. `SECOND_TURN` means transmission at the intended exit was not established. `MISS` means the incident ray missed. `INVALID` covers an unusable mesh, ambiguous crossing or invalid input. The signed turning margin is sin²(incidence) minus (ambient index / solid index)². Positive margin above numerical uncertainty is required.

Run the [prism test](../tests/qualification/optics_test.omg) with both a dry face and an altered external index. Check mechanical occlusion and keep the reflector free of glue. A successful ray alone says nothing about source divergence, losses, useful brightness or surface polish.

## Process inputs

The two starting routes below use the dimensional assumptions in [fits.omg](../../geometry/mechanics/fasteners/fits.omg). They are examples for testing a proposed design. Obtain material data, a calibrated sample and the manufacturer's limits before making a release decision.

| Proposed route | Size model | Other assumptions |
| --- | --- | --- |
| MJF PA12 | Supplier compensates mean shrinkage. Residual tolerance ±(0.150 mm + 0.001 × length). Vertical hole diameter bias −0.100 mm. | Minimum finished wall 1.0 mm. Use the actual build orientation for allowables. |
| Injection molded ABS | Uniform linear shrinkage 0.4–0.7%. Scale cavity by 1/0.9945. Add ±(0.040 mm + 0.0005 × length) and applicable feature bias. | Minimum wall 1.0 mm and smooth-wall draft 1°. No side actions. Rib root 40–60% of parent thickness and height ≤3 times parent thickness. |

Use `dimension` with the nominal finished length and a signed process bias in micrometres. Both ends of the shrink range are applied to the tool length. The returned interval bounds the result under those assumptions. Do not apply the tooling transform again to the product. A negative lower bound on a tiny feature signals a process risk. Replace assumed ranges with calibration results. Keep hole bias separate from isotropic shrinkage.

Use `rib` with the actual root section excluding its fillet, tip thickness, height and adjoining wall. For a straight symmetric rib the root minus tip thickness must allow at least twice height times tangent of the draft. This rules out tall, thick or under-drafted ribs for this policy. The verdict covers those equations only. The API does not infer which faces constitute ribs or simulate sink, packing, warp, ejection or cooling. Leave unidentified ribs unverified.

## Sampling and failure semantics

* Use `sections.first_stock` after a cast or indexed query from air. It requires two distinct crossings with entry and exit orientation and no sign ambiguity at either boundary. An unrelated later tangent does not invalidate this span. Choose a direction tied to the feature, such as a series of horizontal sections through a sloping sill. Check the full length and both positions. A separate rib farther along the ray cannot contribute to the first interval. The result is a directional span.
* `sections.cast` normalizes the supplied direction, so distance stays in millimetres. It discards hits within 0.000001 mm of the start, merges coincident hits at triangulation diagonals and invalidates ambiguous opposite-facing hits. A valid ray may miss. Check both presence and orientation before using either distance.
* For repeated sections use `sections.build_index` with caller-owned leaf, node and triangle ID arrays, each at least `hdr.tcount` long. It validates the mesh and [collider](../../geometry/solid_kernel/core/collider.omg) coverage. Reject an overflow. Pass the same mesh, tree, leaves and nodes unchanged to `sections.indexed` and `surface.localized`. Only the ID scratch gets overwritten. Rebuild after any mesh edit. Indexed rays have a positive maximum distance in mm. Long rays additionally filter candidate boxes against the finite segment. Short rays use the enclosing box alone. Only the triangle tests establish a crossing. An exit exactly on that endpoint counts, a miss beyond the endpoint is unknown. Equal-distance hits on an edge can choose different incident face IDs from the linear scan.
* `surface.localized` casts one inward normal per triangle whose centroid lies in a closed box. It searches the entire indexed mesh for each ray’s first exit, including material outside the box. Pick a radius larger than the wall requirement. Empty selections and ambiguous crossings are invalid. Read the missed, grazing and measured counts. Zero measured walls gives no thickness. A witness identifies the origin and opposing faces of the thinnest measured section. Even exhaustive centroid coverage leaves between-sample behavior open.
* Use `surface.localized_samples` with the same index and box for thin lips and changes in curvature. Give each point as two strictly interior barycentric weights for corners B and C. Both must be positive and sum to less than one. The selection still uses the centroid, so some probes can fall outside the box. Empty or invalid stencils fail. Use at most 65,535 points and keep the product of point and triangle counts within a 32-bit unsigned integer.
* `surface.corner_stencil(0.02, @mutable points[..])` writes seven locations into a seven-element array. The first is the centroid. The next three put weight 0.96 on one vertex each and the final three put weight 0.49 on both ends of an edge. Check the return value. The inset must be between zero and one third and large enough to produce distinct interior weights. Confirm the number of probes and inspect any grazing or missed exits. These samples can reveal local thinning missed by centroids. They do not prove a minimum over the whole face.
* `surface.inspect` examines every triangle for unsigned two-sided draft. A triangle is below the threshold if the absolute dot of its unit normal and pull axis is below the sine of the required draft. This strict screen includes lands, shutoffs and straight bores. Investigate each area before selecting a split or adding slides. Angle alone cannot establish release.
* The second pass samples triangle centroids at equal cumulative area intervals. The budget is 1–4096. Repeated selections on one face count once. A ray along the inward normal stops at the first exit. The reported thickness requires the exit normal within 30° of the ray direction. Check `measured_walls` against `probes`. Grazing exits, edges and unvisited faces can hide thinner regions. The minimum describes the accepted samples.
* An outward ray follows the possible pull direction for each sampled inclined face. Re-entry into material is a blocking witness for a straight two-half tool. The survey identifies both triangles and a point. Parallel faces are evaluated by draft. A clear finite sample leaves unsampled obstructions unknown. The work bound is linear in triangle count at fixed sample budget.
* `fasteners.measure` expects a point on the axis just outside the head and a direction toward the blind receiver. The bearing radius must traverse the head seat and receiver shoulder. It measures the seat, grip and blind floor, then radial sections at 10% and 90% of the pilot depth in each of 4–128 sectors. Use separate checks for tool access, shank passage and alignment.
* `axial_margin` combines independent size extremes for the grip, pilot, outside diameter and screw length. The remaining radial section accounts for thread major diameter. Supply allowable stresses in MPa for the intended build and combined axial preload plus service demand in N. Thread capacity uses effective measured shear stress times π × minimum pilot diameter × minimum engagement. Net tension uses allowable stress times the annular area outside the major diameter. Subtract factored demand from the smaller capacity. A coupon must capture the thread form and engagement efficiency. This approximation excludes torsion, fatigue, bearing, creep, bending, crack initiation and local stress concentration.
* Invalid input, an unresolved section or missing load data cannot yield a positive qualification. A failed sample disproves a bound. Favorable samples remain unknown under [three-valued metrology](../metrology/verdict.omg). A process choice and material ID do not establish material properties.

## Check changes of slope on a finished surface

Use [facets.inspect](facets.omg) on a paired solid in millimetres. It visits each undirected edge once, including triangulation diagonals. Select a closed box of edge midpoints. Supply a nonzero direction and a minimum signed cosine that **both** incident faces must meet. For example, choose +Y and a small positive cosine to exclude the vertical walls of slots from a roof inspection. Use −1 to include all orientations. An invalid mesh, invalid query or empty selection returns `valid = false`.

Read `peak_deg` as the largest unsigned angle between adjacent geometric normals. The result records the halfedge, midpoint, count and total length in the selection. The normals come from vertex positions even if the metadata contain old normals. Deliberate creases belong in separate regions or outside the selection. A small angle cannot establish the correct profile, continuity across a boundary missed by the box or a minimum radius. Compare sections and thickness independently. The [sheet tests](../tests/sheet_test.omg) exercise edge pairing, orientation and invalid data.

## Verify a skin across a cutout

Use [sheet.inspect](sheet.omg) on a paired panel or shell with a fresh [section index](sections.omg). Supply the closed box containing the region of interest and a nonzero axis. Every triangle centroid inside the box is eligible. Faces parallel to the axis within an absolute normal dot of 1e-7 are counted separately. Each other face must see air outward and one exit inward within the whole solid diagonal. This detects a second skin or overhang even outside the box. Pull clearance along a different tool path is a separate question.

For drilled and punched panels, `sheet.oriented` accepts a minimum absolute cosine from 0 to 1. This restricts measurements to a chosen inclination on either skin. Grazing faces below the threshold are separate from parallel faces. Bound `excluded_projection_mm2` against a declared allowance for both groups before interpreting a selective survey. A nearly vertical slot wall can have substantial surface area and almost no projection.

Check `valid` for usable inputs and at least one probe. Require `single` to exclude stacked, missing and ambiguous sections. Review the first rejection point and face. The minimum, maximum and mean include only accepted probes. The mean weights axial thickness by area projected perpendicular to the axis. Both skins contribute when both are in the box, so `projected_area_mm2` is the sum of sample weights. Measured, rejected and parallel areas use physical face area. All lengths are millimetres. No centroid survey certifies unsampled edges or true minimum wall thickness.

Run the [tests](../tests/sheet_test.omg) from the Fabrica root with `omega build --offline --compare-tests --group SheetTests::run source/design/build.omg`.

## When registration competes with thread retention

Use [locator.interval](locator.omg) for two identical pins with the first centered. Fit the maximum pitch mismatch into the second pin's radial play. Include the board pitch error separately and use the smallest allowed drill. The wall calculation applies the process limits to the flats around the larger of the screw thread and pilot. Use an across-flats ratio of one for a cylinder or cos(π/n) for an even regular n-sided post. Check `valid` and `feasible` before proposing a diameter. A negative interval identifies incompatible requirements under this datum strategy. A feasible interval still needs thread, load, warp and assembly checks.

## Find local wall deficits

Start with the [finished STL command](../../platform/headless/README.md#screen-a-finished-part) for a machine-readable report. For a kernel solid, call [sections.build_index](sections.omg) on the finished paired mesh, then [surface.deficits](surface.omg) with the same mesh, index, scratch for at least one hit per face, a positive threshold in mm and a minimum opposing cosine in (0, 1]. Rebuild the index after any edit.

The probe at each triangle centroid travels inward as far as the threshold. Only a strictly shorter first exit can fail. A shared vertex excludes an incident face. Check `adjacent`, `thin.grazing`, `thin.missed` (no shorter exit) and `thin.ambiguous` separately. A complete sweep means all centroids were visited without ambiguity. The minimum is available only for a nonzero `thin.measured` count. A failure in a partial sweep remains evidence of short stock. `source_mm2` adds the areas of failing source triangles and can include both sides of a wall. It does not estimate the footprint of a defect.

[screen.wall_deficits](screen.omg) records a count in 5110, the shortest opposed exit with source and exit face numbers in 5111 when present, and ambiguous rays in 5112. A partial sweep without any observed failures leaves 5110 unknown. A clear sweep is sampled. Sloping sills, shared-vertex tapers and short defects between centroids still need [local probes](surface.omg) and section measurements. Compare the original sections before changing an interface.

The two sides of a raised letter can form an opposed pair. Follow the recorded face numbers to the feature, check its stroke against the selected process and check the substrate independently with [screen.relief](screen.omg). Never interpret a narrow stroke as a through-wall measurement or silently discard a short reading.

## Shared reporting policy

[screen.skin](screen.omg) uses 96 area strata, a two-sided Y pull, the MJF PA12 and injection ABS assumptions above, and the [evidence format](../qualification/README.md). It emits checks 5101–5105 covering wall limits, area below one degree of draft, pull obstructions and minimum draft. Look up the thin-wall and obstruction witnesses by face index in the finished part. Section probing is a screening method. A short narrow region can fall between probes. Check critical webs separately. Use [surface.inspect](surface.omg) directly for a different axis, budget or draft requirement.

MJF and injection rows represent different manufacturing routes. A tool draft failure is specific to molding. Do not treat a combined report as proof that either process is qualified.

From the Fabrica root run

```sh
omega build --offline --build-dir build/process-check --compare-tests --group ProcessTests::run source/design/build.omg
```

## Two independent locating pins

Use [registration.fit](registration.omg) for parallel round pins and round holes on two rigid parts. Each locator has its own finished pin and hole diameter band. For regular polygons use the pin flats and hole flats for their minimum diameters, and corners for maxima. Include pin form, bore straightness and metrology tolerances in these bands. Supply finished pitch bands for the two parts. Check `valid` first. Overlapping locator footprints and malformed bands are invalid.

`first_centered` requires the second hole to accommodate all pitch mismatch with the first pin on center. `floating` allows the two pins to share pitch error. Both are worst-case insertion tests. If either pin may exceed its hole, neither test passes.

Use [registration.drift](registration.omg) at every contact or aperture in the assembled plane. Use coordinates from the first pin, positive along the line to the second. The bound includes loose translation and rotation about either end, even when assembly starts with the first pin centered. Add all residual station, fixture and frame errors at that point in millimetres. Check `valid` before reading `maximum_mm`. A failed floating fit has no drift bound.

For actual pitches p and h, the squared difference between their vectors is (p − h)² + ph × (2 sin(θ/2))². The vector difference is bounded by the sum of the two maximum radial plays. Dividing that sum by the square root of the minimum pitch product bounds the rotation chord per unit distance. The second-origin estimate also includes pitch mismatch. A bound above a target leaves alignment unresolved. The estimate makes no allowance for elastic deformation, tilted pins, frictional locking or external stops.

## Delivered mesh sections

Pass only the active vertex and index slices to `loft_vertical`. Loft positions are in centimetres. Origins and returned distances are in millimetres. Provide one result per origin and choose the sign of the vertical axis. The scanner reuses the section crossing rules, including coincident diagonals and opposed tangent hits. It does not reconstruct topology. Verify solidity separately. For a joint with an overlapping wall, place opposing rays on the actual load-bearing seats and measure each clearance individually. The two global bounds cannot locate the bearing plane.

## Measure a circular return

Build the [section index](sections.omg) on the finished solid. Specify an `Arc` from an independent centre, radius, start direction and perpendicular unit tangent. Use a positive sweep up to a full turn in radians and 1 to 65,536 intervals. The end station is included, so a full turn samples the start twice. Supply millimetres of empty approach outside the reference radius and enough inward distance to reach the first exit. All origins must be outside the workpiece and clear of other stock.

Check `complete` before using the result. Missing or reversed crossings stop the survey at the first incomplete station. A positive delta means the skin lies outside the reference arc. `min_span_mm` and `max_span_mm` measure the first uninterrupted material along the ray. On sloped walls these are radial spans. Use [surface measurements](surface.omg) for normal thickness. Coverage is sampled and depends on the angular pitch and the separate heights inspected.
