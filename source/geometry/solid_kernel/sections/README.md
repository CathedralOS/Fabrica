# Section lofts

[Solid kernel](../README.md) · [Tests](../../tests/solid_kernel/sections_test.omg)

Use these operations when a continuous cover must meet a wall at existing vertices. Work in one product frame. Keep the survey, dimensional assumptions, independent sections and limits in the product.

| Task | Operation | Contract |
| --- | --- | --- |
| Fit an inset plate to a pocket | [Tangent outlines](#offset-a-tangent-outline) | Signed radii, shared tangents and corresponding stations through a range of offsets. |
| Preserve analytic arcs and bores | [Contour and radial sweep](#sweep-a-constant-section-with-true-arcs) | Validate the section, then sample with separate outer and inner sag limits |
| Fit a printed field to a convex die | [print_field.partition](print_field.omg) | Two straight rails span the field. The returned end caps and the field cover its CCW face once. Check the physical mounting bed separately. |
| Close a through-section | [solid_sweep.loft_loop](../ops/solid_sweep.omg) | Supply at least three equally sampled, consistently wound sections with aligned vertex indices. For a washer, supply outer base, outer top, inner top and inner base. The last ring joins the first with no caps. Reject unequal counts, overflowed sketches and short slices. Pair the half-edges and inspect folds separately. |
| Interpolate a 3D guide | [profile.sample](profile.omg) | Finite knots at strictly increasing parameters. Each component uses monotone cubic Hermite interpolation with secant end slopes and weighted harmonic means in the interior. A component turning point has zero derivative. |
| Project a pitched parting grid | [pitch.resample](pitch.omg) | Rotate and translate the source columns. Require a single height at each assembly Z and set an explicit bound on [extension of end segments](#pitch-a-parting-grid). |
| Interpolate a height survey | [profile.field](profile.omg) | Supply independent X and Z coordinates, Y in row-major order, and scratch knot slices of exactly the axis lengths. The operation interpolates each X row and then the Z column. Both interpolators reject extrapolation. |
| Fit a row budget | [adaptive.select](adaptive.omg) | Select a common subset of stations with the smallest sampled peak interpolation error for the given row count and minimum pitch. |
| Specify the join | [profile.join and trace](profile.omg) | A span has endpoints and local derivatives. For tangent continuity align the end derivative of one span with the start derivative of the next. Use distinct directions for a crease. The output slice sets the number of samples including both ends. |
| Distribute stations on a return | [profile.trace_by_turn](profile.omg) | Keep a fixed vertex count and spend more stations where the tangent changes quickly. |
| Carry a recess through tessellation | [recess_track.grid](recess_track.omg) | Build tangent and rim stations from a straight run and a semicircular end. Keep the margin on the surrounding surface. |
| Open a selected region | [rim.open_selected](rim.omg) | Give one mask byte per triangle, with nonzero for removal. Require a single retained boundary cycle. Zero means discard the scratch copy. |
| Sweep a recess | [profile.recess](profile.omg) | Supply nonnegative distance from a point or path, run to the rim, depth at centre and convex lip radius. Returns positive drop and its signed derivative. Check `ok`. Both arcs are tangent at the join and horizontal at the ends. |
| Round one profile corner | [profile.tangent_arc and arc_point](profile.omg) | Fit a circular fillet between two bounded straight segments. |
| Round an inclined land | [profile.inclined_land, arc_point and project_land](profile.omg) | Join three directed lines with two circular arcs. The radii can differ and the turns can have either sign. [Check the available runs](#inclined-lands) before lofting. |
| Round a return | [profile.tangent_return](profile.omg) | Cut two meeting Hermite spans at local parameters strictly between 0 and 1. The result keeps the lead and tail at their original positions and connects them with a tangent cubic. Check `ok`, then sample the three spans with [trace](profile.omg), sharing endpoints. |
| Set a local wall offset | [profile.inset](profile.omg) | Supply the outward normals of the two planes and a positive thickness. Their common inward displacement is limited by the requested miter ratio. Opposing normals, zero normals and over-limit miters fail. |
| Fit two rails before splitting a side wall | [rails.guide_column](#guide-a-descending-column) | Supply the original column, two surveyed rails and an end transition for each side. Recheck the hollow shell. |
| Register a family of curved section lines | [rails.register](rails.omg) | Give one column of (Z,Y) stations per X, ordered by increasing Z. Corresponding stations can move along Z with the contour. Mirror about the first X if needed. Both diagonals of every cell must preserve positive projected area, including the transition collar. Discard the grid after a failure. |
| Follow a curved deck | [panel.station and rim](panel.omg) | A rounded rectangular grid with dedicated corner stations in a +Y frame. Use an inset to create a constant-width edge treatment. Supply the part's heights. The rim uses [grid-capped dome indexing](../ops/solid_csg_builder.omg). |
| Cut or print identification marks | [glyph.contour](glyph.omg) | Request a centred outline by ASCII, ring and height in mm. Ring 0 is the boundary. Rings 1 and 2 are counters. Empty ring 0 means the glyph is unavailable. The same coordinates drive the [cutting dies](../../../platform/headless/solid/lettering.omg) and [print masks](../../../manufacturing/cad/print_mask.omg). |
| Form a bowed housing or socket | [formed.profile and loft](formed.omg) | Use 2–24 rounded rectangular rings with 48 or 64 corresponding stations. Offset runs along local Y. `flared` takes the difference in width between the top and bottom ends. It keeps the station centre width and rejects an end narrower than or equal to the corner diameter. The parabolic bow raises the positive-Y wall and dies out at both sides and on the opposite wall. A return to earlier axial stations can form a recessed bore. |
| Cut a sloped end on straight guides | [formed.inclined](formed.omg) | Specify draw depth per unit of local Y. Use [incline_station](formed.omg) for the matching cutter. |
| Measure a rim | [nesting.land](nesting.omg) | Compare concentric or offset rings at a common station. For each outer edge, test every inner vertex against the inward half-plane translated by the required positive width in mm. |
| Register film or lettering on a formed face | [nesting.register](nesting.omg) | Pass the exact face section, orthonormal frame and finished vertices. The signed minimum margin uses the inward half-planes of all edges. Low and high offsets are measured from the face station along its normal. Require a valid result and compare all three measurements with the application tolerances. This bounds the whole triangle batch on a convex face. Check disconnected components separately for seat contact. |
| Check exterior draw | [nesting.draft](nesting.omg) | Supply only the run of receding outer rings in increasing station order. Set a positive angle in degrees, strictly below 90°. Each span needs a signed setback of at least its axial run times the tangent of that angle. |
| Improve a triangulated height field | [subdivide.improve](subdivide.omg) | Reconnect poor diagonals in selected smooth regions while preserving vertex locations and patch boundaries. |
| Resolve overlapping edge samples | [indexed_patch and apply_guide](#refine-a-triangular-blank) | Use curve positions where a selected region crosses a noncontiguous control grid. |
| Refine triangular blanks | [subdivide.insert](subdivide.omg) | Insert an explicit station on each sampled edge and split its paired neighbor in the same operation |
| Measure turns after refinement | [subdivide.audit](subdivide.omg) | Measure every edge of each triangle with a new vertex, including the boundary against unchanged neighbors. |
| Refine a row of quad edges | [refine.build](refine.omg) | Insert one four-point interpolant on each selected edge and remesh both incident cells. Opposite splits continue a strip, single splits close it. |
| Open a paired solid | [rim.open_prefix](rim.omg) | Work on a copy. The omitted faces must be the first N triangles. Supply one scratch link per original vertex and an exact-length index slice. The cut must produce a single boundary cycle from the given anchor. |
| Sew two strips | [bridge.cell](bridge.omg) | Use matching index pairs a–b and c–d, with diagonal a–d. A shared endpoint may collapse one triangle at a pole. Set patch tags before sewing and reverse the winding for a mirror. |
| Select a diagonal on a smooth strip | [bridge.sew_cell](bridge.omg) | Use the same arguments as `cell`. Set the last argument `minimize_turn` to true to compare both legal diagonals and retain the smaller angle between face normals. |
| Refine a long twisted cell | [bridge.long_turn and sew_strip](bridge.omg) | `long_turn` selects a–b and c–d when their combined length exceeds the transverse sum times the requested ratio and both diagonals exceed the allowed normal turn. Pass the cosine of that angle. Supply new indices sampled from the source profiles, with one shared index per divided edge. `sew_strip` accepts `INVALID_U32` for an intact edge and fans into a neighbouring cell with only one division. Preserve marked edges and check adjacent turns, section errors and folds after sewing. |

## Guide a descending column

Use [`rails.guide_column`](rails.omg) on a scratch copy of a surface net
when one side of a housing follows separate curves at two heights.
Express the column in one local frame, with X along the wall, Y up and
positive Z toward the measured edge. Define each guide by a point, the
rise of the section plane per unit X, its plan slope and a radius.

The plane has Y = start.y + rise × (X − start.x). The column must descend
strictly relative to each plane and cross it once, ending below it.
In X,Z the rail is straight up to `start`, then continues on a tangent
circle turning toward −Z. Stop before the vertical tangent. Use zero
radius for a straight rail. Give each of `enter` and `leave` the increasing
X limits for one end transition. Both intersections must fall inside
the overall range. The upper one must lie above the lower one.

The function samples both intersections on the original polyline.
It applies Z offsets to the existing vertices, blends the two offsets
between the planes and fades to the original column over `runout`
millimetres below the lower intersection. X and Y stay fixed. The
mesh and its offsets can miss a target between vertices, particularly
on a bend or across a plane. Measure finished sections and check for
folds after hollowing. [StationMeshTests](../../tests/solid_kernel/station_mesh_test.omg)
exercise oblique intersections, endpoint transitions and invalid guides.

## Sew a smooth strip

On a warped cell the diagonal determines which two planes form the surface.
Use `cell` for a prescribed split or an intentional crease. For a smooth
strip `sew_cell` with `minimize_turn` first requires the same valid a–d
split. It keeps that split at a shared pole, when the b–c split fails
the winding or fold checks, or when the gain in normal cosine is at most
10⁻¹². On a reflected strip reverse the patch as for `cell`.

This preserves the four boundary edges and the patch metadata. It can
move the surface **between** the input vertices. Choosing a smaller
angle within one cell need not improve the angle across its neighbors.
Measure section heights, slopes and clearances on the complete loft.
[The tests](../../tests/solid_kernel/sections_test.omg) include a warped
strip, a flat tie, an outward direction that vetoes a lower angle, a
fold and a mirror.

## Sample a tight return

Use `trace_by_turn(span, points, turn_radius)` to sample one smooth
Hermite span into a fixed number of stations. Supply at least two
points and a finite nonnegative radius in the units of the span.
The result includes both endpoints and follows the original cubic.

The sampler divides the parameter interval into 32 steps.
Each step contributes its chord length plus the radius times the
distance between its endpoint unit tangents. Divide the accumulated
measure evenly, interpolate parameters and evaluate the original
span. A radius of zero approximates equal arc length. With a positive
radius, a bend of one radian spread over small steps carries about
the same additional weight as a straight segment one radius long.

The input must have nonzero endpoint velocities and ordered cubic
control points when projected onto the chord. Check the return value
before using the output. Uniform parameter sampling remains available
through `trace`. Check chord error, turns between adjacent cells and
folds separately, especially where two spans have different rates of
curvature. The quadrature gives no hard bound on the resulting mesh.

## Trim a corner

For a pair of straight edges of lengths `a` and `b` meeting at their shared
endpoint, cut back by distance `d` with parameters `1 − d/a` and `d/b`.
The bend has endpoint derivative length
`2 × chord / (1 + cos(turn/2))`. At a right angle this produces the usual
cubic approximation of a quarter circle of radius `d`. For curved edges,
the cuts use the original local parameters, and the endpoint tangents
come from the derivatives there. Neither the speed nor the radius has
to be constant. Check the section against the required radius.

A gap, a stationary cut, opposing cut tangents or a reversal of a new
control polygon projected on its chord fails the operation. The latter
check is conservative. It cannot establish that adjacent sections form a
regular surface. Inspect the final solid for folds, facets and wall thickness.

## Match a crown

Use `formed.opposed(row, return_bow)` to set an independent rise outward along negative Y. The offset and height refer to the original rectangle. The two spans then have centre coordinates `offset + height/2 + bow` and `offset − height/2 − return_bow`. This family has 64 stations. Apply it to every row including any straight ends with zero rise. A mixed-count loft or draft check fails. A land can compare different counts because it tests every point against every edge.

Use `formed.rounded_return(row, radius)` for a different corner radius along negative Y. The positive-Y edge keeps the section radius. Both radii must be positive, fit the narrower width after flare and sum to less than the height. The side tangencies stay in order even when one radius spans more than half the height. This preserves the 48 or 64 corresponding stations. Recheck `nesting.draft` after changing radii since a wider section can cut back inside its neighbour near a corner. See the [profile and withdrawal tests](../../tests/solid_kernel/formed_test.omg).

### Allocate stations to corners and spans

The default profile uses seven chords per quarter and seventeen per bowed span. To improve the approximation at fixed ring size call `formed.balance(@mutable rows[..])` once on the whole family before making any profiles, checking withdrawal or lofting. The call chooses one allocation for the positive-Y edge and a second for an opposed return. Every row keeps its corner tangencies at the same indices. The 16-point straight return of a 48-point ring stays fixed. An invalid section or a mixture of 48- and 64-point families leaves all rows unchanged.

Each 32-point block spends `k` chords on each corner, leaving `31 − 2k` on the span. The search compares all 15 allocations. It minimizes the larger of two values over all rows.

- Nominal quarter-circle sag is `radius × (1 − cos(π / (4k)))`.
- The span interpolation bound is `rise × u² × (1 − q + 6q u²) / (31 − 2k)²`, where `u = 1 − 2 × radius / width` and `q` is the quartic blend. This follows from the maximum second derivative of the span and the square of its chord step divided by eight.

The allocation preserves the radii, flare and rise parameters. The vertex positions sample those same curves at different stations. Bow and flare warp the circular arcs. Check the finished surfaces, clearances and withdrawal after choosing the sampling. `formed.loft` and `nesting.draft` reject incompatible corner allocations even if the point counts match. The [allocation tests](../../tests/solid_kernel/formed_test.omg) cover tangencies, fixed budgets, invalid families and mismatched draws.

### Fit the span

To fit measured intermediate depths, apply `formed.crowned(row, blend)`. The blend ranges from 0 (the default parabola) to 1 (quartic). At the positive-Y edge the nominal rise is `bow × (1 − u²) × (1 + blend × u²)`, with `u = 2x / width` before flare. Both profiles have the same peak rise and end displacement. Use interior samples to constrain the blend. The finite set of vertices need not include the peak itself. Check intermediate positions on the finished part.

## Incline a section

Use `formed.inclined(row, slope)` when an opening or cut plane is oblique to the direction of assembly. Local coordinates follow `w = station + slope × v`. The sketch keeps its projected width, depth, corner radii and offset. Changing the incline leaves the insertion direction fixed. For an arbitrary mating profile supply its sketch and a right-handed unit frame at the plane intercept to `formed.incline_station`. This projects along the draw axis and updates both the coordinates and the frame. Failure preserves both inputs.

A land requires coincident intercepts and inclines. Its gap is measured in projection. Registration reports signed distance along the original draw axis from the local plane. For exterior draft, supply increasing intercepts with positive spacing throughout the projected row pair. Verify the loft separately. Lofting alone does not certify nesting, closure or draw.

For inclined rows `nesting.draft` bounds the triangle slope conservatively. Let `g` be the minimum positive projected gap, `d` the maximum axial separation of the two planes over their combined local Y extent and `k` the greater absolute incline. The triangle with one edge on a ring would have run at most `d` if that ring were flat. Restoring its slope adds at most `k × gap` to the run perpendicular to the edge. The bound `gap / (d + k × gap)` increases with positive gap, so `g / (d + k × g)` bounds both possible diagonal choices. `run_mm` reports this denominator. A negative gap fails even if both planes are well separated.

## Allocate mesh rows

Provide 2 to 128 strictly ordered station positions and one to 32 scalar values at each position. Flatten the values station by station, in the same profile order at each station. Use one physical unit for all the values. The output slice fixes the budget of 2 to 32 rows including the first and last stations. A nonnegative minimum pitch prevents adjacent rows from crowding a tight bend. Check `valid` before reading the result.

For each admissible span, `select` tests the linear interpolant at skipped samples on every profile. For a given row count and last station it retains the predecessor minimizing the worst error across that span and the optimal preceding spans. The maximum reported error covers only these samples. Check additional sections on the final triangles after offsets, trimming and finishing. Scratch occupies about 192 KiB per call. Use this in the compiler, outside per-frame rendering.

## Read section measurements

Use an orthonormal frame. Both checks measure the complete profiles used in the loft, including the bow and flare. Check `valid` and `passed` before using the dimensions. `draft` identifies the smallest signed slope by its first row index, projected gap and axial run. With `reverse` clear, the reported edge belongs to that row and the vertex belongs to the next. The reverse check measures the outer endpoints against the corresponding edge on the smaller ring. This covers both possible diagonals of each ruled cell as corner radii change.

An offset half-plane test is conservative on concave sections. The measurements apply to the supplied profiles before cutting or joining. They make no claim about internal returns, tooling access, released parts or final wall thickness. Run `SectionLoftTests::run` in [the geometry build](../../build.omg) for straight, bowed and flared examples.

## Refine selected edges

Use [refine.grid_sample](refine.omg) before inserting new points in a curved grid. Supply the original row-major array, its column count, the lower column and row of the cell, and local parameters `u`, `v` in [0, 1]. Keep a full row and column of smooth neighbors beyond each end of that cell. The two passes interpolate along columns first, then rows, scaling the average of incoming and outgoing unit directions by each chord length. This preserves unequal spacing on straight rails and the original knots on curved rails. Sample repeated refinements against the same original grid. A missing neighbor, zero-length chord or invalid parameter rejects the sample. The caller still needs to check new face normals and separation from the opposing wall.

Use [refine.build](refine.omg) for local angular resolution on an all-quad master before offsetting, splitting or assigning face metadata. Pass only the active point and quad prefixes. Each `Span` names four distinct consecutive IDs on a smooth, uniformly parameterized guide. Supply only the middle edge once, in either direction. The new vertex at the halfway parameter is `(9(a+b) − before − after) / 16`. This four-point interpolation retains the original samples. A sharp corner needs a different guide.

In [the Catmull–Clark evaluator](../ops/solid_master.omg), level two leaves the active quads and points in the A buffers. `level_two` reads a vertex ID on the 4 × 4 patch of a parent quad by following its rotated children. The coordinates of the parent's four vertices are (0,0), (4,0), (4,4), (0,4). The parent must have all sixteen child quads in the supplied slice.

Pass one scratch `Quad4` per input face. For Q quads, V points and S spans allow V+S vertices, 2(Q+S) triangles and three halfedges per triangle. Each span scans the faces to verify its neighboring guide edges and both windings of the split edge. Use this for bounded local strips in the compiler. The two incident quads share one new ID. Continue a row by splitting the opposite edge of a cell. End the row in a three-triangle fan. Splits on adjacent edges of one cell, duplicates, missing neighbors, reversed midpoint progression and child facets facing away from the parent fail. A failure invalidates the output.

Check the returned topology, intersections and offset orientation. Interpolation can overshoot a tight bend. The stencil checks cannot determine which edges follow a design guide or certify global clearance. The [cube regression](../../tests/solid_kernel/sections_test.omg) spans two rows and checks their shared edge, signed volume and invalid requests.

## Refine a triangular blank

Use [subdivide.region_stations](subdivide.omg) for a blank with no grid addresses. Provide a rigid placement from the master into a measuring fixture, an axis-aligned box there and a positive length in millimeters. This selects each paired edge strictly longer than that length whose midpoint falls inside the closed box. Returned stations stay in master coordinates. Check `Batch.ok` before using the samples. A short buffer reports the required count. For successive regions, insert each nonempty batch and select again on the updated mesh. Recheck spans and turns after fitting the surface. A length threshold on the original midpoints gives no bound on the fitted surface.

Use [subdivide.grid_stations](subdivide.omg) when the paired blank retains the original control grid as contiguous vertices. Give its base vertex, columns, rows, and the vertex count before the first insertion. Select inclusive windows in quarter intervals of the original grid. A window must contain both ends of an edge, including cell diagonals. Overlapping windows do not double count. Provide one address per added vertex across all passes. Keep this array and the grid unchanged between consecutive calls to `grid_stations` and `insert`. Require `Batch.ok` and pass its active count to `insert` when positive. Space for the addresses and edge stations, tangent support and exact representability of midpoints are checked. Run `StationMeshTests::run` in the geometry test build for boundary cases.

For a bend that runs mostly along one parameter, [subdivide.directed_stations](subdivide.omg) can split only edges that change column (`ACROSS_U`) or row (`ACROSS_V`). Both include the diagonals. Choose `BOTH` for the same operation as `grid_stations`. Keep the same address buffer between passes. Inspect the turn at each boundary and between rails, because reducing subdivision in one direction can leave long chords in the other.

Use [subdivide.indexed_patch](subdivide.omg) when the guide is a rectangular grid of existing vertex IDs scattered through the mesh. Supply the IDs in row order, at least four rows and four columns. Include one border row and column on each side for tangent support. Each ID must be unique and in the active vertex range. Allow one temporary point per ID and one address per vertex. The returned stations use original halfedge indices. A previously split edge is absent, so a later sample cannot change its midpoint.

When a region selection and a curved guide overlap, gather **both before insertion**. Use [subdivide.apply_guide](subdivide.omg) with increasing halfedge IDs from the same mesh. It replaces only the positions where the selections intersect. The region keeps its length and its edge IDs. Check `ok` and the count of replacements, including whether a zero count makes sense. Unordered IDs, repeated IDs and invalid samples fail before writing. After insertion gather any remaining stations on the updated mesh. See the [station tests](../../tests/solid_kernel/station_mesh_test.omg) for a noncontiguous grid, overlapping selections and short buffers.

Use [subdivide.insert](subdivide.omg) before offsetting a paired triangulated blank. Supply the active subset of edge samples. Each station holds a halfedge index from the original and the intended point on the new surface in the same frame. Either orientation identifies the edge. For example, take the midpoint in the draw plane and evaluate the surface there. Supply each undirected edge only once. Do not select a protected feature boundary or an edge of a face carrying an analytic surface ID.

For V vertices, T faces and S inserted stations provide capacity for V+S vertices, T+2S faces, 3(T+2S) halfedges, a pairing table sized for the result, and 3T temporary indices. Children keep their original face tags, operation and material. One child uses the old face index. Each pair shares one inserted vertex. Cells with two new vertices use the shorter diagonal in the remaining quadrilateral.

Require `ok` and recheck the expected topology. A reversed or degenerate child can invalidate the working mesh. Discard it on failure. This local orientation check leaves global self-collision, surface error, offset folds, clearance and minimum wall to separate measurements. Rebuild the edge selection after each pass.

### Audit the refined boundary

Save the vertex count before the first insertion. Call [subdivide.audit](subdivide.omg) after the last successful insertion and before reordering or compacting vertices. Pass this saved count as `first_new`, the cosine of the largest allowed angle between geometric normals, and one scratch `u32` per active vertex. The audit clears the scratch. Require both `valid` and `passed`. An empty or unreferenced appended range, broken pairing, disconnected vertex fan, degenerate face, invalid threshold or short buffer fails. With `first_new = 0` the range covers the entire solid.

Every triangle containing a vertex in the appended range contributes all three edges, including an old edge across from a new sample. A child can retain its parent’s triangle ID. Normals come from the triangles themselves. The audit counts touched faces and unique edges, returning the least `cosine`, the halfedge `edge` on a touched face and the midpoint `at`. No spatial mask or crease exemption applies. Choose a refinement region that includes a smooth transition into the coarse mesh. If a single split leaves a steep sliver, extend the sample window on the underlying surface and measure again. The [boundary test](../../tests/solid_kernel/station_mesh_test.omg) catches a steep turn between a retained child and a completely unchanged neighbor. Check nonlocal intersections and shape error separately.

## Reconnect a sampled patch

Sampling a curved surface at edge midpoints can leave a long triangle
with the correct height at all three vertices and a very wrong slope
between them. Use [subdivide.improve](subdivide.omg) between sampling
passes on a patch that is single valued in the requested projection.
Supply a paired solid, a byte per face selecting the patch (nonzero),
and one scratch `u32` per vertex. The input must have one fan per
vertex. The operation writes only the halfedges and face normals.
Rebuild derived lookup tables before using them again.

Set `Projection.normal` to the outward direction of the height field.
Choose a minimum dot product for the two source face normals, a maximum
per-swap displacement in millimetres and a sweep budget from 1 to 32.
Keep intended creases in different face groups, or select only one side.
The angle veto uses the current faces. Group, feature, operation and
material boundaries stay fixed, and indexed analytic surfaces stay out
of this tessellation operation.

Both diagonals must yield positive projected area in each of the two
faces. The alternative diagonal must be absent from the mesh. The
smaller of the two projected altitude-to-longest-edge ratios must
increase by more than 0.000001. At the crossing, compare the heights
on both diagonals. Their absolute difference there is the peak for
that one change because the piecewise-linear surfaces coincide on
the perimeter. Every pass ends after visiting the directed edges
once. A pass without changes ends the search early.

Check `Retile.ok`, the sweep count, changes and maximum move. Each move
has its own bound. Several moves can accumulate, so measure final
height and normal errors against the defining surface and check
clearance again after machining. The [parabola test](../../tests/solid_kernel/sections_test.omg)
starts with 26.57° of centroid normal error and ends below one degree.
It also checks blocking by a patch boundary, opposite silhouette,
feature, crease threshold and displacement limit.

## Complete a replacement

1. Check the cut result. The returned loop follows the retained halfedges in order from the relocated anchor. Its indices refer to the compacted vertex array. Read the boundary stations there.
2. Interpolate the interior guides and sweep the chosen cross sections. Use the returned indices directly at the boundary. Reuse an index where two sections share a pole.
3. Check every cell. For a projected region provide an outward vector. Both triangle normals must face it. A zero vector permits a free turn. The diagonal always rejects a collapsed triangle from distinct vertices or normals separated by 90° or more.
4. Run [build_halfedge_pairs](../core/solid_core.omg) after all new faces and check the topology. Discard the working copy on any failure. The cut and cell operations are in-place and may have written a partial result.
5. Measure the completed geometry. The miter is a local plane constraint. It cannot establish a wall bound on curved surfaces. Use [separation](../relations/separation.omg) for opposing surfaces and non-neighbor pairs, and [section profiles](../../reference/section_profile.omg) for holdout locations.

The componentwise interpolator preserves the range of each coordinate between knots. It does not certify arc-length spacing, global surface injectivity or dimensional agreement with a donor. Explicit derivatives can overshoot. Choose sampling density using section error and verify the resulting triangles.

### Inclined lands

For a single corner, pass three ordered 2D points and a radius in millimetres to `tangent_arc(a, b, c, radius_mm)`. The fillet rounds B, travelling from A toward C. A zero `radius_mm` in the result signals failure. The same constraints on available length, finite coordinates and tangent resolution apply as for each corner of an inclined land. Use `arc_point` for the returned arc and check `ok` before consuming each sample.

Give `inclined_land(a, b, c, d, first_mm, second_mm)` four ordered 2D points in millimetres. The sharp corners at B and C define the slope of the shelf between them. A and D bound the available wall lengths. Each radius uses a setback of `r × tan(|turn| / 2)` along each neighboring line. Check `Land.ok` before using the result. Nonfinite inputs, nonpositive radii, collinear directions, unresolvable tangencies, exhausted runs and intersecting arms fail. All three remaining straight runs and both setbacks must exceed 1e−10 mm. The absolute sine of each turn must exceed 1e−12.

Follow A to `first.start`, sample the first arc, retain the `length_mm` straight from `first.finish` to `second.start`, sample the second arc and continue from `second.finish` to D. Pass each returned arc to `arc_point(arc, t)` for a fraction of its signed sweep between 0 and 1 inclusive. Check `ArcPoint.ok` for each point and unit tangent. End samples reuse the stored tangent points. Positive turns run counterclockwise. Check the lofted triangles separately for draft, wall and folds, especially where adjacent profiles have different radii.

Use `project_land` to register an existing point against the complete finite profile in millimetres. Keep the returned `Land` unchanged, including A and D in `start` and `finish`. The projection compares all three bounded segments and both circular arcs. A turn only accepts radial projections within its angular span. A segment ends exactly at each adjacent arc endpoint. The result includes the unit tangent in travel order. Equal distances keep the earlier candidate. For uncertain correspondences, verify the distance and the order of projected stations separately. Invalid input produces `ok = false`.

Use `land_chord` to decide whether to split a straight edge along this guide. Supply its section endpoints and a `ChordLimit`. Set `support_mm` to the largest offset trusted at either endpoint, `sag_mm` to the positional tolerance and `slope` to the tangent of the permitted change over half an edge. An invalid query returns `ok = false`. Check `supported` separately. An endpoint beyond a finite end or too far off the survey, or a projected target that folds the span, leaves the chord unsupported.

The suggested point offsets the projected midpoint by the mean signed normal offset at the two ends. This follows local taper. Either excessive displacement or excessive slope sets `refine`. The midpoint test cannot bound deviation along the full interval. Verify the result against independent sections, remaining wall stock and tool access. A tighter exterior approximation can consume material needed by an adjoining joint.

[Land tests](../../tests/solid_kernel/land_test.omg) cover signed turns, input limits, finite ends and opposing arms. Run `omega build --offline --compare-tests --group LandTests::run source/geometry/build.omg`.

### Keep a rim in the mesh

[recess_track.depth](recess_track.omg) measures the drop from a reference surface in local U,V coordinates. The closed end lies along positive V. Use the same tool in `grid`. Divide the bowl and return independently by angle. Each complete row follows both straight flanks and their semicircle. Row zero shares a single pole. The last two rows are the exact rim and a positive margin outside it.

Call `point` at each station and place the result on the intended surface in the host frame. Use `index` to address the samples. An invalid station has index `grid.vertices`. Close the straight end on the reference surface, including any run-out inside the cut. [The offline replacement operation](../../../platform/headless/solid/README.md) accepts this point array and a mask.

### Circular recesses

Use a single unit for distance, run, sag and lip. With `0 < sag < run`, the sum of the concave tool radius and the convex lip radius is `R = (run² + sag²) / (2 × sag)`. The join lies at `run × (1 − lip / R)`. A positive lip smaller than R keeps both arcs. Outside the run the drop and slope are zero. A straight path with a round end produces a cylindrical channel ending in a spherical pocket.

A return smaller than the wall thickness can fold a constant normal offset. In that case design an independent inner section, preserve station correspondence, inspect both sets of face normals and measure separation between the two finished surfaces. Tangency alone cannot guarantee wall thickness.

### Pitch a parting grid

Use [pitch.frame](pitch.omg) for a rotation about positive X in radians between −π and π, followed by a translation in assembly axes. Check `valid` before applying `forward` to survey points or `inverse` to assembly points. Supply finite points. A shifted X origin carries all columns by the same amount. Give the split tool the shifted X interval too.

Use `basis` to pass the same rotation and translation to a `Frame3` consumer such as [section registration](../../../design/qualification/README.md). An invalid pitch produces a zero frame. Check `rigid_frame` before mapping any points.

Call `resample(frame, columns, source, heights, target, max_extension, out)`. Each `Rows` describes the first Z coordinate, positive Z spacing and row count including both ends. Supply at least two source rows and one target row. The two grids may have different Z spacing. Each slice contains exactly its row count times the column count. Store X columns contiguously within each Z row. Express all lengths in the same units.

Each straight source segment is rotated before intersecting assembly Z. The routine checks strictly increasing projected Z in **every** column, even outside the target interval. A fold means the rotated survey cannot provide one continuous height for that draw direction. Change the frame or retain a 3D tool. A finite nonnegative `max_extension` permits extending just the first or last segment by that distance along assembly Z. Use zero to forbid extrapolation. The caller must keep the extensions outside critical stock.

Check `Report.ok` before cutting. On success `extension` is the largest distance used. On failure output is untouched. Use `folded`, `beyond`, zero-based `column` and `source_row` to locate a reversed span or excessive extension. Other failures include nonfinite data, mismatched dimensions and collapsed station spacing. See [PitchTests](../../tests/solid_kernel/pitch_test.omg) for signed rotations, analytic planes and negative controls.

## Offset a tangent outline

Use [parallel.section](parallel.omg) for a plate, a clearance pocket and the smaller profile at the end of a bevel. List the supporting circles in counterclockwise perimeter order. Each [corner](parallel.omg) specifies centre X, centre Y, signed radius in millimetres and minimum chord count. Use a positive radius for an outside turn and a negative one for an inside turn. The solver constructs the common tangent between each pair, including the last and first.

For example, this slot is 30 × 10 mm before the 0.3 mm inset.

```omega
let ends: [|parallel|::Corner; 2] = [
    |parallel|::corner(10.0, 0.0, 5.0, 4u32),
    |parallel|::corner(-10.0, 0.0, 5.0, 4u32)
];
let f: |parallel|::Family = |parallel|::Family { least_mm: 0.0, most_mm: 0.5, sag_mm: 0.02 };
let part: |parallel|::Section = |parallel|::section(@ends[..], f, 0.3);
```

Use the same family for every section. Subtracting the same inset from each signed radius leaves each tangent direction fixed. The largest outside arc occurs at the least inset and the largest inside arc occurs at the most inset. Sizing chords on those two limits keeps stations paired even when the required count would change on an individual curve.

Require `valid`. The analytic path is `edges[..count]` with area `area_mm2`. Pass it directly to a [constant section exchange](#sweep-a-constant-section-with-true-arcs). Use `sketch` for lofts and check `peak_mm` against the requested sag. Each corner contributes one directed arc and one straight line. Include both arc endpoints in the sketch budget. A failed call returns an empty path and empty sketch with overflow set.

Supply 2–64 corners, a minimum of 1–128 chords per arc and a strictly positive sag limit. No turn may collapse, exceed 180° or exhaust the 512-point sketch. The minimum straight tangent length is 0.000001 mm. The solver checks both limiting contours and each requested section for crossings. Inspect the finished mesh, its separation from mating parts and intermediate motion independently. Tests include a growing internal fillet, missing tangents and an unachievable chord tolerance.

## Sweep a constant section with true arcs

Start with [contour.inspect](contour.omg). Supply 2–128 counterclockwise
edges and 0–16 round through bores in section coordinates, all in mm.
Each edge starts at its own `start` and ends at the next one, wrapping
back to the first. Use `bend = 0` for a line. Use +1 for a
counterclockwise circular arc around `centre` or −1 for clockwise.
Split arcs over 180° at an intermediate point on the same circle.
For a circle, give the two ends of a diameter as the starts of two
positive semicircles. Keep the two radii equal within 1e−8 mm.

Check `valid` before reading net `area_mm2`. A self-intersection,
reversed perimeter, disconnected arc, touching bore or bore outside the
material rejects the section. The intersection tests and the signed
circular segment correction operate on the curves. The numerical
tolerance does not establish a production clearance. To sample a
validated span, pass its edge, endpoint, zero-based ordinal and number
of intervals to `sample`. Check the returned validity and chord sag.

For one circular bore, [radial_prism.make](../ops/radial_prism.omg)
connects each sampled outside point to a bore point along the same ray.
Supply a rigid frame at the first end and a positive length along its
normal. Choose a division count for each outer edge, including straight
ones. The rays must advance in positive order, covering one turn. Keep
each step below 180°. The smaller endpoint radius times the cosine of
half the step must exceed the bore radius. A concave section hiding its
own outline from the bore may be valid for exchange while failing this
mesh operation.

For N total divisions, provide at least 4N vertices, 8N triangles and
24N halfedges plus pairing scratch. N must be between 3 and 8,192.
Set separate outside and bore sag limits in mm. Require `solid.ok`
and read `peak` for the worst measured departures. The section area
times length gives `volume_mm3`. Compare it with the independent
mesh volume in `solid.signed_volume_mm3`. Keep the [analytic STEP
writer](../../../manufacturing/README.md#exchange-a-swept-section)
on the original curves. It accepts the same section, frame and length.

Run the [geometry tests](../../tests/solid_kernel/contour_test.omg)
with `omega build --offline --compare-tests --group ContourTests::run source/geometry/build.omg`.
