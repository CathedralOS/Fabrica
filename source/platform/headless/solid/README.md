# Headless solid export

A product compiler owns its dimensions, mating frames, operations and physical probes. This package owns reusable memory, topology checks and encoders. Callers can use it without initializing a window, renderer or emulator.

| Step | Entry | Invariant |
| --- | --- | --- |
| Author | [solid_arena.omg](solid_arena.omg) | Construct a `SolidSlot` in millimetres. Keep inputs, scratch and result slots distinct. Check each Boolean and the intended geometric change. |
| Add inner stock from paired sections | [core_relief.omg](core_relief.omg) | Measure the proposed taper and check unresolved limits before splitting. |
| Make a drafted cutter | [draft_die.omg](draft_die.omg) | Verify nested sections and a closed, positively oriented loft before a Boolean. |
| Prepare | [finish.omg](finish.omg) | Run `finish_mm` once on each completed part with an explicit tolerance. The N64 uses 0.001 mm. Check the report before any export. |
| Locate a detached piece | [shells.diagnose](../../../geometry/solid_kernel/relations/README.md#locate-detached-faces) | If finishing fails, inspect the smallest component before resetting the slot. A sealed internal void can have zero open edges. |
| Check | [kernel](../../../geometry/solid_kernel/README.md) | Inspect the finished geometry at all datums. Require expected feature count, wall sections, positive volume and fit. |
| Pack | [packed_solid.omg](../../../geometry/solid_kernel/export/packed_solid.omg) | `slot_export_fcad_and_stl` compares every packed triangle corner with the STL position. Split normals can duplicate render vertices. |
| Exchange a straight extrusion with true arcs | [section_export.publish](section_export.omg) | Use the [line and arc contour](../../../manufacturing/README.md#exchange-a-swept-section) and its original frame. Record the checked file in the same receipt book as faceted solids. |
| Exchange | [faceted_step.omg](faceted_step.omg) | `encode` exposes the byte buffer for verification. `export_faceted_step` writes the same paired solid as planar STEP faces. A STEP reader can import it as a solid. The feature history remains in source. |
| Reopen | [solid_arena.slot_from_fcad](solid_arena.omg) | Pass a raw base64 v2–v4 archive, destination slot, CSG work and export work. Require `true` before querying the solid. Both scratch spaces may be overwritten. See the [exact import contract](../../../manufacturing/README.md#recheck-an-installed-fcad-asset). |
| Consume | [FCAD](../../../geometry/cad_ingest/cad_asset.omg), [STL](../../../manufacturing/mesh/stl.omg), [3MF](../../../manufacturing/three_mf/plate_3mf.omg) | V2 stores float32 millimetres. V1 remains readable. Weld identical positions separately for each 3MF object to preserve contact between distinct solids. |

## Cut a smooth, one-ended recess into a curved skin

1. Define a [section track](../../../geometry/solid_kernel/sections/recess_track.omg) with the half width, depth, return radius and straight run. Choose longitudinal stations and angular intervals for the arch and both tangent arcs. The perimeter includes a margin beyond the rim.
2. Evaluate the track in a rigid local frame. Supply the actual 3D points including any substrate camber and run-out. The two rails share a spine at radius zero. Use `index` when packing the vertices. Derive and check any inner wall before replacing the exterior.
3. Select a connected disk of faces with identical surface and material metadata in a scratch slot. The entire track must fit strictly inside the hole in projection. [recess.replace](recess.omg) keeps both boundary loops fixed, retessellates only the surrounding strip and returns the pairing report. Discard the scratch slot on failure. To connect arbitrary nested loops, use [annulus.join](annulus.omg) with a clockwise opening and counterclockwise insert. The [tests](../tests/annulus_test.omg) show the winding and metadata.
4. Check finished edges against the intended rim, face slopes against the design and both walls for clearance, self-intersection and minimum stock. Pairing alone establishes none of those. Contact with a cutter or later mesh reduction can erase rows, so inspect the exported surface too.

## Local visibility for real-time views

Before reading an external base64 literal, call [packed_solid.canonical_text](../../../geometry/solid_kernel/export/packed_solid.omg). Supply just the bytes between the quotes. The check rejects empty input, whitespace, invalid characters, misplaced padding and nonzero unused bits. Check the FCAD version, payload size, indices and geometry separately. Trusted embedded assets can skip this additional scan.

The standard encoder writes FCAD v2. To account for the sky blocked by the part itself, use `slot_export_visible` with positive search radius (mm) and 8 to 128 cosine-weighted directions per corner. [Exposure](exposure.omg) queries an indexed copy of the paired solid. The solid stays immutable. Each triangle corner contributes its area-weighted estimate at barycentric weights 1/2, 1/4, 1/4. This quadrature preserves linear changes across the face when projected onto the corner basis. Sampling only the boundary can darken a broad engraved floor. Use `Settings { radius_mm: 4.0, count: 32u32, .. }` to soften every hit with a squared falloff up to the search radius. For a finite horizon, set `opaque_mm` equal to the radius. Every ray intersecting opaque stock within that distance then contributes zero, as in a direct sky test. For a soft cutoff, set a smaller opaque distance. With `opaque_mm: 2.0` and a 4 mm search, a hit at 2 mm blocks all the light from that direction and a hit at 3 mm blocks one quarter. Keep the opaque distance in [0, radius]. This approximation of ambient access is independent of the direct light direction. Inspect deep pockets against the [studio tracer](../../../rendering/studio) before choosing a range. No occlusion is inferred from a part name, material, color or height.

FCAD v3 adds one byte per split vertex after the unchanged geometry payload. The direct [mesh emitter](../../../rendering/mesh/cad_emit.omg) packs it into the existing ambient visibility field on load. Adapters that pose the decoded vertices themselves can call `apply_visibility` on the exact original vertex span. Keep the same order. Compare against the v2 version and check the STL positions. [Tests](../tests/exposure_test.omg) cover sample distribution, mismatched spans and metadata.

Use `slot_export_seated` to evaluate an assembled state in addition to the isolated body. Supply the opposing part in the same coordinate system. For several blockers, initialize a spare slot and call `slot_append_occluder` for each actual solid at its installed pose. The triangle index only needs positions and winding, so this temporary slot omits parametric surface definitions. Keep the editable originals for manufacturing. The source and blocker group each need valid paired edges and must fit their own slot. The [visibility pass](exposure.omg) copies their triangle positions into a shared offline index of up to 131,072 faces. It traces the nearest hit across both bodies, retaining independent vertex and edge indices. A malformed solid, incomplete index or invalid ray fails the export. This extra workspace is used only at build time. The exporter writes only the source part and appends a second visibility plane in FCAD v4. See [pose selection](../../../rendering/README.md#assembled-lighting) and the [byte checks](../tests/exposure_test.omg).

These estimates cover the specified static arrangements. They omit transmission, bounced light and changes between sampled arrangements. Never use them as clearance or line-of-sight tests.

## Duplicate vertices during a cut

Use [`weld_exact`](finish.omg) only when a paired Boolean result has coincident endpoints of an edge under distinct vertex IDs. Each connected group must match coordinate by coordinate at full precision. The operation re-pairs the result, requires one shell and unchanged Euler characteristic, total area and signed volume, and checks that exactly two already degenerate faces disappeared for each vertex removed. A call without a contraction fails. There is no proximity search across unconnected parts. The final `finish_mm` check still rejects every degenerate face.

For repeated Booleans on one closed body, [`prepare_cut`](finish.omg) keeps the surviving coordinates in f64. Use it before subsequent cutters if the preceding cut contains coincident points or collinear faces, or if its planar subdivisions would exhaust the next operation's capacity. It joins only connected edges at most 1e-9 mm long, limits the displacement from a chain of such edges to 4e-9 mm and rejects changes to the Euler characteristic or shell connectivity. A kernel-degenerate diagonal can be exchanged only within a feature, with its middle point strictly inside the shared edge in projection and at most 1e-9 mm away. Both new triangles must preserve the orientation of the adjacent one.

Pass zero rounds to skip planar reduction. Positive rounds bound additional passes over redundant subdivisions, with a local plane tolerance of 1e-9 mm. This is a numerical cleanup budget. Check all important features and screen the final surface for collisions after `finish_mm`. Discard the slot on failure. [Regression cases](../tests/reduction_test.omg) include endpoint, folded and off-edge candidates.

[Stepped parting](parting.omg) attempts this repair only on a valid, tagged lip with zero-area splits after clipping. It then checks the measured lip area and the count of positive-area triangles for exact equality. The remaining tagged triangles must all have positive area. A collapsed lip, unrepaired collinear face or disconnected component still fails. See [count regressions](../tests/reduction_test.omg).

## Rigid assembly paths

Use `slot_straight_travel` in [solid_arena](solid_arena.omg) for two paired solids in the same frame. Supply a spare slot and the start and end translations of the moving part in millimetres. Establish a separate starting fit first. A part wholly inside a solid can have positive surface separation. The procedure advances by 85% of the lower bound remaining above the requested clearance. The displacement bounds the possible decrease anywhere on the moving surface. Each pose is made from the original geometry. The last report contains the distance along the path and the [separation result](../../../geometry/solid_kernel/relations/README.md), including limiting faces when available.

Use `slot_gap` for a static pair or `slot_separation` with explicit contact seats. Supply the moving and fixed solids, search distance in mm and CSG workspace. Read `valid` before the lower bound and `witness` before the point. Each call reserves 256 KiB of local scratch for up to 65,536 fixed **faces**. Reusing the vertex union-find parents for this query fails at face 32,769, even if both shells fit the solid arena.

Use `slot_arc_travel` for a hinge. Supply its pivot in millimetres, a nonzero axis and two angles in radians. The largest vertex radius sets the conservative displacement bound. For a custom pose budget, construct a straight or arc path, set its `max_poses` and pass it to `slot_travel`. Check `passed` before using `swept_mm` as a lower bound over the whole motion. The `exhausted` flag distinguishes the pose limit from a blocked next step. These calls preserve the final checked placement in the scratch slot. See [rigid travel](../../../geometry/solid_kernel/relations/README.md#check-rigid-assembly-travel) for the failure modes and witness semantics.

The bound is capped by the search radius, which must exceed the requested clearance. A zero step, invalid query or 128-pose limit stops the check without a pass. Only the straight path is covered. Check contact stops separately from free travel.

## Captive plungers

Use [plunger.measure](plunger.omg) on a paired housing with an open bore. Place the datum at the unpressed contact, normal toward the exterior. Size the probe just outside the bore for the local rim, and set the search ceiling beyond the proposed key face. A second probe covers the entire flange and its radial allowance. Their axial spans determine both stops and the rolled rim. Specify radii and travel in millimetres. The [fit tests](../tests/plunger_test.omg) cover missing stock, contact relief, binding and retention at the inradius of a polygonal flange.

Pass the same spec, contact and successful fit to `build`. Check the finished solid again after cutting markings. The radial bound covers the rigid axial stroke on that axis. Retention compares the inscribed flange to the nearest material. Check distributed seating, adjacent keys, side loads, rotation, tolerances and membrane response separately. A relief around the stem allows the switch to extend into the skirt during compression.

## Guided plungers

[Keyway](keyway.omg) adds a tab to a circular flange and two rails to a housing. The contact datum's X direction points along the tab. Keep engravings in a separate frame if their orientation differs.

1. Choose a guide with its root inside the inscribed flange and beyond the bell. Use `separation` on each pair of parallel stations. This conservative projected gap includes the flange, tab and rails. A negative result may mean the centre-line axis cannot separate the outlines.
2. On a sloping roof, `append_bearing` can extend the bore wall into the cavity above the travelling flange. It measures the lowest ceiling over the flange plus running clearance and leaves the same clearance above the endplay envelope. Check the radial wall between the bore and the inscribed bearing polygon. Include this tool in the batch before hollowing, then bore the finished wall.
3. Use `append_rails` on each station **before** removing the cavity from the housing. The lower limit of its search must be inside the cavity and above obstructions. The roof in the flange cylinder sets the rail length. Verify that the cutters are disjoint, subtract the batch from the cavity tool and check the volume removed and topology.
4. Measure the finished housing, build the plunger with the same spec and datum, then `add_tab`, engrave and finish. Call `inspect` on both paired solids. The prism sweep covers continuous axial travel of the tab with running clearance laterally and endplay axially. Its centre starts outside the upper wall.
5. Check both signed stops. `blocked` samples a material column near the side of the tab. It rotates that column to the proposed angular limit and requires actual rail material there along the full stroke. Rays from the centre must exit beyond both ends. A short rail, missing tab, reversed side or unpaired solid cannot establish engagement. See [PlungerTests](../tests/plunger_test.omg).

When the cavity height varies across a switch array, use [keyway.append_planned](keyway.omg). Specify a required and a preferred extension, plus the axial reserve beyond the board keepout. The planner subtracts the flange thickness, stroke, twice the endplay and the reserve from the gap between the lowest ceiling and the board limit. It chooses the lesser of this allowance and the preferred extension. Require `Plan.valid` before using the tools. If the allowance falls below the requirement the station fails. Inspect `available_mm`, `extension_mm` and the bearing in `seat`. Use `plan` directly for an existing cavity scan. [PlungerTests](../tests/plunger_test.omg) cover a shortened reach, the preferred reach, inadequate headroom and invalid measurements.

For continuous support with a fixed extension, replace steps 2 and 3 with one `append_guided` call per station. The tool joins a sleeve and a rail pair in the same batch and uses one cavity scan. `sleeve` returns the planned axial limits and minimum radial stock. Supply the **outside radius of the drill** and a positive minimum wall in mm. The check accounts for the inscribed sleeve and flange polygons. The extension lowers both the sleeve and the rail ends from their original positions. Its lower bound is zero. The board keepout limits how far the rails can descend. Discard a partial batch on any failure. Verify the resulting wall and bore on the finished solids.

A flat sleeve floor can set the retaining seat for the flange and tab simultaneously. For positive clearance include a seating reserve in the nominal plunger fit above the required axial clearance in `inspect`. A tab gauge tangent to a ceiling fails the sweep. Check that the lowered tab still engages at both travel limits.

A blocked orientation on each side bounds free spin about the fixed axis. It does not measure contact torque, minimum load-bearing area, first-contact angle, tilted or laterally displaced motion, manufacturing error or tolerance buildup.

## Direct paths through a sleeve

Use [shroud.inspect](shroud.omg) on closed, outward-oriented mating solids in their rest frames. The axis runs from the retaining lip toward the visible end of the shaft. Choose a sleeve radius just outside the drill, shaft and lip radii inside the polygon flats, and a lip plane within the retaining flange. Pick the guide floor where a continuous sleeve begins. Set the upper limit below the crown roll at **full travel**. Enter all lengths in mm. Inspect the running fit and both axial limits separately.

The verifier requires material across the entire retaining annulus, an inner cylindrical band on the shaft throughout motion and a fixed sleeve outside the passage. [Annulus occupancy](../../../design/assembly/bore.omg) rejects boundary intersections, voids and unresolved classifications. A 12-step search returns a lower bound on continuous engagement. The witness bands are 0.002 mm wide to avoid tangencies. They provide evidence of material occupancy, with wall thickness checked separately.

For a straight path within the measured guide, let the inner and outer radii be *r* and *R*. At the two ends the projected points must lie within *R*. Their midpoint must stay outside *r*. These conditions bound the squared lateral span by 4(*R*² − *r*²). At the flange plane, the largest possible squared radius is bounded by *R*² + 4(*R*² − *r*²) *f* (1 + *f*), where *f* is the axial gap divided by engagement length. Full depression gives the greatest gap. A positive radial margin places every such ray within the verified flange. A nonpositive result is inconclusive. See [the ring fixture](../tests/plunger_test.omg).

This bound covers centred axial motion including arbitrary yaw. It excludes lateral offsets, tilt, flex, tolerances, reflections and paths entering elsewhere on the assembly. Confirm complete assemblies separately with targeted sightlines.

## Drafted markings

Use [engrave](engrave.omg) with a closed sketch at the nominal surface, a right-handed frame, depth, positive overrun and draft slope in millimetres per millimetre. Build the outer cutter with `outline`. For each preserved island use `counter` with a positive extension past both ends. Each hole must remove material and reduce the tool Euler characteristic by two. Require `cut` to remove a positive minimum volume while preserving the part Euler characteristic. Discard the scratch result on failure. Finish and inspect intersections, residual walls, dimensions, tool access and draft after cutting.

Use [engrave.draw](engrave.omg) when the land is inclined to the mold pull. Start with the die dimensions measured perpendicular to the land. Pass the outward pull vector. The returned die travels along that vector, scaling depth and overrun by the inverse cosine and scaling its draft slope by the cosine. The two planar offsets and the normal depth remain unchanged. Section planes keep their original normals. Check for zero depth, which indicates an invalid or backwards pull. Place any raised lettering at the transformed lower section of its seating die. Check release on the finished part. This operation alone cannot certify draft after surrounding cuts.

[Lettering](lettering.omg) provides centred solid tooling for a small set of uppercase symbols (A, B, C, E, F, G, I, L, M, N, O, P, R, S, T, U, W, X, Y), digits 0–9 and the hyphen. The nominal height controls the pitch. Unknown glyphs fail. Pass a nonzero ID to `cut_feature` to mark a row of recesses after the counters have been formed. This lets downstream wall checks distinguish die surfaces from the main cavity. Use `raise_feature` for a centered row on a planar seat. Each union must add stock and embed a positive volume in the seat, including glyphs with counters. As with `cut_feature`, discard the workpiece on failure. For a raised letter, pass the same outward-facing frame to `raised_die`. Its `depth_mm` is height above the seat and `overrun_mm` is overlap into the part. A nonzero ID tags the resulting solid as a boss. Union it with the part and check the rise after cleanup. For a custom raised outline use [engrave.relief](engrave.omg) with up to two counter sketches. The sections share the same draw axis. The stroke narrows and the counters widen towards the free end. [MarkingTests](../tests/marking_test.omg) check draft direction for the die and both counters, invalid tooling and missing contours.

## Finish a long chain of edge splits

Use [finish_mm](finish.omg) on a connected slot before publishing. Its usual 16 passes select disjoint pairs for diagonal replacement. When many CSG intersections become collinear in exchange precision, only the partition next to the remaining positive-area triangle can advance in a pass.

If the paired exchange result still contains degenerate faces, the finisher attempts exact splits only. A point must lie strictly between both ends of its edge and all three coordinate projections must pass [exact collinearity](../../../geometry/solid_kernel/boolean/exact_tri2d.omg). Both replacement triangles must preserve winding and exceed the kernel area floor. The two faces must agree in tags, material and surface. This phase preserves points and the outside edges of the pair. Each additional pass rebuilds adjacency and must strictly reduce the number of degenerates. The initial remaining count bounds the extra passes. A stalled, unpaired, disconnected or degenerate result fails. Cutting and exact-weld operations keep their original policies.

The [fan fixture](../tests/reduction_test.omg) inserts 27 edge stations on one side of a tetrahedron. It checks the final positions, counts, area, volume and Euler characteristic, and verifies rejection at a material boundary or tiny off-axis crease that a rounded cross product misses. Run `omega build --offline --compare-tests --group ReductionTests::run --psi-work-budget 500000000 source/platform/headless/build.omg` from the repository root.

## Reducing redundant cuts

Call `lean_mm` in place of `finish_mm` to reduce planar subdivisions after finishing. It allows 24 rounds. `lean_mm_with_budget` accepts a round limit, with zero running just the finishing stage. Use [`lean_with_span_mm`](finish.omg) for a panel where long diagonals would interpolate surface normals from one bevel all the way to the opposite edge. It limits the two new spans of each retained replacement triangle, in addition to the geometric tolerance. Pick a positive limit in millimetres up to 1e6. It does not subdivide pre-existing edges. Sample a long ruled surface at construction time if it already exceeds the limit. [Reduction tests](../tests/reduction_test.omg) separate the span bound from the plane and winding checks.

Each round selects [disjoint collapses](redundant.omg) on planar faces and straight edges. Retained points stay fixed. The full fan must preserve winding, satisfy the two common neighbours test and keep old and replacement planes within 2.5% of the specified tolerance at the opposing points. Every replacement triangle must have minimum altitude greater than the reduction tolerance, measured as twice its area divided by its longest side. This rejects a collapse that flattens a triangle even when the plane and normal are unchanged. Existing slivers outside the replaced faces can survive. Each round checks vertex and face counts, pairing, degeneracy and Euler characteristic. The last check includes connectedness.

These are local bounds. Compare the two surfaces in both directions and repeat feature checks before publishing. [ReductionTests](../tests/reduction_test.omg) cover plane error, collapsed triangles and reversed winding.

## Bounds and failure modes

Allocate scratch storage once outside the runtime hot path. A slot holds up to 32,768 vertices and 65,536 triangles. The packed format has a 16-bit vertex index. The STEP buffer holds 32 MiB. Check counts, overflow state and return values. Publish a manifest only after all requested outputs succeed. A failed run may have written a subset.

Finishing merges very short connected edges with a bounded vertex displacement. It can flip a diagonal to improve a sliver. The displacement bound applies to merged vertices. It is not a surface-error guarantee. Recheck topology, orientation, degeneracy, connectedness and Euler characteristic. An internally paired surface can still intersect itself, lose a recess or collide with another part. Test nominal parts and entire motion envelopes independently.

No material behavior, molding process, machining setup or physical qualification is inferred from a file format. Validate threaded features, tool access, tolerances, wall thickness, draft, shrinkage and any reference alignment separately.

## Splitting a housing on a stepped seam

Use [parting](parting.omg) for a paired master in the positive Y draw frame. Supply one height grid covering the complete stock, in row-major Z then X order. Use millimetres throughout.

1. Set the skin thickness and the wall needed by the joint. The lip widths at a straight side are inset minus half the side clearance, and wall minus inset minus half the side clearance. Net engagement on a straight side equals overlap minus axial clearance.
2. Call `cavity` on the unsplit master. The band keeps its full width out to the specified vertical distance on both sides of the parting surface. A smooth runout returns to the skin thickness. The field uses the [same triangle diagonal](../../../geometry/solid_kernel/ops/solid_panel.omg) as the cutter. Its resolution depends on the master vertices. The build rejects flipped offset faces.
3. Call `prepare` once per half before changing either skin. Keep the two prepared solids distinct. Where a planar split needs opposed 45° edge breaks, use `bevel_band` to form a straight reference band for these offsets and a recessed band for the exterior master. Preserve the rest of the parting band.
4. Call `split` with the same parameters and upper/lower choice used to prepare that slot. Supply separate scratch slots and a shift buffer of at least (nx + 1) × (nz + 1) entries. Success replaces the prepared solid with its half. Check both results, subtract the common cavity and finish the parts.
5. Sample the final parts with `station` along both lips, including tight corners and ends of openings. Provide two XZ positions across the step and the same top Y above both halves. Each ray must cross a material interval of each part in sequence. Results include both axial gaps and signed overlap. Require positive engagement and a bilateral gap tolerance with `engaged`. Avoid ribs and secondary shells above the measured interface. These samples alone cannot establish continuous overlap, lateral clearance or absence of a sightline.
6. To test a second path along the seam, give `screen` a `Fan` in the same XZ frame. The outside endpoints cover `origin` through `origin + span`, inclusive. For each one, add `travel` and then sweep the inside endpoint along the span direction by ±`drift_mm`. Use an odd number of directions to include the centre. Use `sight` with the zero-based critical index to recover the endpoints. Each measured overlap must cover the full path length times `pitch_tangent` plus the requested reserve in millimetres. For example, pitch 0.01 allows 0.01 mm vertical drift per millimetre of travel. A missing interval or bad clearance fails the screen. On success the result records the minimum remaining overlap after pitch. This test covers the sampled paths. Keep checks of intermediate angles, deflection and manufacturing allowances separate.
7. For a hollow upper or an overhanging roof, use `screen_between` with bottom and top Y planes enclosing both solids. The lower trace starts above the floor. The upper trace starts below the leaf and reverses that first material interval onto the same datum. A one-sided trace could stop at a disconnected roof layer. Both rays must enter and exit the intended material before the gap measurement is usable.
8. Inspect the actual STEP feature on both halves, post-cut wall thickness, self-intersections, board clearance and the closing path. Side clearance is an offset difference, not a bound on separation during assembly. Curvature and further cuts change local dimensions. See [tests](../tests/parting_test.omg) for joint limits, grid interpolation and edge breaks.

`bevel_band` expects a simple XZ polygon of 3 to 512 points in either winding, without a repeated endpoint. Supply three rows of storage and populate XZ of the first row. Generate the reference with `exterior=false` and the exterior with `exterior=true` from the same contour and joint. Each part retains `break_mm` on its lip after the split removes the middle axial gap. The cutter rejects local reversals, excessive miters and overcuts at the nominal shoulder. Discard the buffer on failure. Concavities can still cause distant parts of the offset to cross, so inspect the resulting solids.

### Avoid narrowing the cavity mouth

A thick seam that quickly returns to normal stock on a near-vertical
wall can trap a rigid mold core. Inspect transverse cuts. The available
opening should grow towards the seam. More material behind the lip can
restore that taper without cutting the visible skin or thinning the joint.

Use `tapered_cavity` in step 2 for these returns. Supply a
`CoreTaper` and one weight from 0 to 1 per master vertex, in vertex order.
Zero preserves the standard band. At full weight, a straight wall gains
`slope` mm of thickness per mm of vertical distance from the inner lip
plane, on both sides. The plane follows the grid minus `overlap_mm`.
The added stock continues through `reach_mm` and tapers back over
`runout_mm`. The ordinary band remains a lower bound at every weight.
Blend patch boundaries in the product frame.

Use `mapped_cavity` where the flank inclination changes along the rim.
Pass one `CoreTaper` and one weight per master vertex in the same order.
Each profile controls the slope, reach and runout at its own station.
The caller chooses the transition between regions. Short maps and
invalid profiles fail, including an invalid profile at zero weight.
The ordinary `tapered_cavity` entry point still shares one profile
across all vertices. Both routes pair the offset and reject inverted
faces before returning a usable result.

`tapered_offset_mm` queries the nominal thickness before miter compensation.
A negative result signals invalid input. [Parting tests](../tests/parting_test.omg)
compare both draw directions, partial and zero weights, runout and
invalid profiles. On curved walls the actual draft depends on the
profile, tessellation and seam slope. Check the finished tool path and
thickness on both parts, especially where the reinforcement ends.

## Add stock to an offset from measured sections

Where matching wall normals converge, first try `translate_band` on
the paired freeform cavity. Supply a unit pull axis and a perpendicular
displacement in mm. A weight of one moves a section as a unit, zero
locks the land, and intermediate weights blend the runout. Keep each
move shorter than its original paired vertex offset. Choose a positive
minimum dot product between corresponding face normals. A failed face
check rolls back the entire shift to preserve the requested section.

This is a local shape operation. It cannot establish containment or
wall thickness. Recompute the requests on the shifted surface, call
`form` and compare `peak_raw_mm` against the stock budget. This is the
widest transverse section at an active vertex before the solver adds
stock. A shift can exceed that budget even when every face retains
its orientation. Check the finished tool and wall independently.

Use [core_relief.form](core_relief.omg) after pairing a cavity and
before changing the indexing of either solid. Provide a paired master
and a freeform cavity with identical vertex order and halfedges.
The operation preserves the outside, connectivity and every locked
vertex. An invalid request or unsuccessful search leaves the prior
cavity for diagnosis. Require `report.solid.ok` before using the result.

1. Supply a unit axis, slope as tangent of the target draft angle,
   positive sampling step and radial probe range in millimetres.
2. Give each vertex a `Request`. Zero length locks it. A positive length
   measures back toward the opening over at most 64 steps. The transverse
   direction comes from the paired wall offset normal to the pull. The
   range must exceed both the local transverse wall and `max_wall_mm`.
3. Review the [section bounds](../../../design/process/core_draw.omg)
   from both actual surfaces. The current depth is the minimum. Growth
   stops at the specified transverse allowance. Existing thicker stock
   stays intact. A missed, ambiguous or inverted interval fails the fit.
4. Read `constrained` for conflicting section limits, `limited` for
   curtailed vertex moves and `peak_shortfall_mm` for the largest
   unmet proposal. These can remain nonzero on a paired result.

The operation uses the existing CSG scratch and two spatial indices.
It halves additions at faces turning too far relative to the master
and retries up to 16 passes. The allowed turn is the larger of the
original worst turn and the requested draft angle. Each face incident
on a vertex can limit its displacement. A depth target at one vertex
cannot guarantee clearance between vertices or in another section.

Run [the box fixture](../tests/core_relief_test.omg) for held vertices,
limited stock, coherent translation, rollback and invalid requests. Check final sections for normal
thickness, [projected overlap](../../../design/process/shadow.omg),
mold split, self-intersections and contact through full assembly travel.

## Make an opposing die for a housing

A draftable sleeve can still leave a reverse ledge when it hits a
sloping shell. Carry the outer run inside the shell, retaining stock
for wall thickness and screw supports. Remove the excess from the
opposing direction before joining the sleeve to the shell.

Use [draft_die.build](draft_die.omg) with a rigid draw frame, 2–24
[formed sections](../../../geometry/solid_kernel/sections/README.md),
a positive minimum angle in degrees and a material ID. Order the stations
from the widest mouth to the narrowest tip along the frame normal.
Supply a separate tool slot and CSG workspace. The
[nesting test](../../../geometry/solid_kernel/sections/nesting.omg)
checks the full contours against both possible triangulations.
The same rows form the cutter. Inspect `draft` for the limiting span
and `solid` for the paired topology. Only `ready` permits using the
slot. Degenerate triangles reject a die even when the volume and
edge pairs are valid. A rejection clears its header, including any prior die.

After subtracting, check the actual material removed, wall stock, release
and access on the joined housing. An independently drafted tool can
still leave an obstruction where two surfaces meet. The
[tests](../tests/draft_die_test.omg) exercise an off-axis mouth,
non-rigid draw, hidden reversal, insufficient angle and stale result.
