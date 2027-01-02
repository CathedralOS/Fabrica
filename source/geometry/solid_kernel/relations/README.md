# Surface relationships

[Kernel](../README.md) · [Geometry](../../README.md) · [Executable examples](../../tests/solid_kernel/relations_test.omg)

Check the **finished paired solid** after Boolean operations, welding and cleanup. The product supplies two disjoint, closed boxes in millimetres. Place them from independent datums. A box computed from the end of the candidate feature would follow that feature when it shrinks.

| Question | Entry |
| --- | --- |
| Did a cut leave an enclosed pocket or detached piece? | [shells.diagnose](shells.omg) counts components and locates the smallest one by face count. |
| Can non-neighboring triangles or two selected regions be separated? | [separation.omg](separation.omg) bounds projected gaps using a checked [BVH](../core/collider.omg). |
| How far is a point from the surface? | [proximity.inspect](#measure-a-point-against-a-surface) locates the closest face, edge or vertex and tests material occupancy. |
| How close can a closed chord come to one triangle? | `segment_face` in [separation.omg](separation.omg) returns a conservative gap in mm, capped at the supplied search limit. Repeat the last triangle vertex to test two segments. Zero means unresolved. |
| Does one connected surface reach both locations? | [reach.patch](reach.omg) follows triangles sharing a nonzero edge. |
| Do two surfaces share an uninterrupted boundary? | [reach.seam](reach.omg) follows paired edges through their vertices. |
| Does the path reach the measured silhouette? | [reach.rim](reach.omg) places a planar anchor at the outermost section of all faces at a given station. |
| What counts as a hit? | [clip.omg](clip.omg) intersects triangles and segments with the anchor boxes and optional corridor. Use `triangle_span` to recover the extreme clipped points along one axis. |
| Can two islands impersonate one surface? | [forest.omg](forest.omg) joins by rank and stores independent endpoint marks per component. |
| Can a duplicated shading normal hide a sharp edge? | [mesh.omg](mesh.omg) reconstructs geometric normals from the positions and checks reciprocal pairs. |

Use `against_base` for unmarked base stock only. Use `against_flags` if the opposing surface has both unmarked and feature-labelled regions. Supply a nonzero low-word mask such as `TAG_INNER | TAG_CAVITY` and ensure every part of the selected family has those flags. Reusing an ID on opposite sides of a housing makes an ID-only test ambiguous. A face in both selections invalidates the result. Shared edges between distinct selected faces give zero clearance.

## Measure a clipped triangle

Call `clip.triangle_span` with three vertices, a closed box and axis 0, 1 or 2 for X, Y or Z. If `found` is true, `point` minimizes that coordinate and `last` maximizes it over the intersection. Ties keep the first vertex in clipping order. Test `substantial` separately when area matters. A plane can cut a line through the triangle or contain it. An isolated vertex, a tangent edge and a positive-area patch can all obstruct insertion. [Closure clearance](../../../design/assembly/closure.omg) uses the minimum after transforming the moving face to its seated frame.

## Locate detached faces

Use `shells.diagnose` after a failed single-shell check. Supply the header, vertices, halfedges, triangle metadata and one scratch `u32` per triangle. It follows reciprocal paired halfedges, so touching at just one vertex cannot connect two pieces. If `valid` is true, `components` counts all shells. `largest_faces` and `smallest_faces` are the extreme face counts. `bounds` encloses the smallest shell and `first_face` is its first triangle in the supplied ordering, breaking ties by lowest index.

Finishing can clear the header's paired flag when a closed piece detaches. This read-only diagnostic checks the reciprocal table, coordinates and faces directly, even with that flag cleared. It reports no counts for malformed tables or degenerate triangles. Inspect the witness in the original frame to distinguish an unintended internal void from a separate part. The diagnostic cannot certify the part or restore the flag.

## Ask about connectivity

Import `{geometry}/solid_kernel/relations/reach.omg`. Start with `between(surface, from_box, to_box)`. For a headless solid slot `part` and request `r`, run the following.

```omega
mutable scratch: [u32; 65536];
let report: |reach|::Result = |reach|::patch(@part.hdr, @part.v[..], @part.he[..], @part.t[..], @r, @mutable scratch[..]);
let spans: bool8 = report.valid && report.connected;
```

Provide at least one scratch word per triangle for a patch or one per vertex for a seam. Reuse the same storage across independent queries. No heap or persistent marks are needed. The graph uses union by rank with logarithmic worst-case depth. A second pass retrieves both witnesses on one spanning component.

- Select a specific operation with `feature(id, role)`. Zero in either field accepts any value of that field. Apply `required` and `forbidden` masks to the low 16 [face tags](../core/types.omg). Every required bit must be set and every forbidden bit must be clear.
- Use `orient(filter, axis, min_cos, max_cos)` for a unit-axis projection of the measured normal. A broad filter can span more than one role. A sufficiently narrow orientation range can isolate the riser of a step.
- Set `bounded` and `corridor` to constrain the whole route. A path around the opposite side of a body can otherwise satisfy a local requirement. Cropping retains positive-area faces for patch traversal and positive-length segments for seam traversal. The only permitted connections lie inside the corridor. Either anchor may be a point or plane. Prefer boxes with physical tolerances when measurements have uncertainty.
- By default `seam` follows the boundary of `surface` against its complement. For a specific pair, set `neighbor` to a second filter. An edge must match the pair in exactly one orientation. Enable `internal_edges` to also admit edges matching in both directions, counted once.
- Require a geometric angle range with `min_deg` and `max_deg` on a seam. The angle between face normals ranges from 0° on a flat to 180° on a fold back onto itself. Use finite angular allowances for tessellated smooth surfaces. Set `require_crease` to also require the [protected boundary flag](../core/features.omg). A flag by itself supplies no dihedral constraint. The patch query rejects seam-specific filters.

## Interpret connectivity

- `valid` requires a well-formed request, sufficient scratch and a paired model with reciprocal halfedges and nondegenerate faces. A seam additionally requires one incident fan per referenced vertex. Check the source manifold before calling. This query does not detect self-intersections.
- `connected` requires one component reaching both boxes. When it is false, `from_hit` and `to_hit` can both be true for different islands. Each available witness has a point and a zero-based face number. Seam witnesses also carry the opposite face number. Absent face numbers use `INVALID_U32`.
- `components` counts all surviving components and `selected` counts their triangles or undirected seam edges. For seams, `length_mm` sums all retained segments and `connected_length_mm` sums the segments of one spanning component, including branches. These lengths are zero for a patch. A connected result alone neither guarantees a unique path nor constrains its width or step height. Pair it with dimensional requirements.
- Spatial clipping uses the supplied double-precision coordinates with no implicit gap tolerance. The result covers the input tessellation. Manufacturing variation and the accuracy of the original datums need separate checks.

Run `omega build --offline --compare-tests --group RelationsTests::run source/geometry/build.omg` from the repository root.

## Trace sightlines

Use [sight.omg](sight.omg) for finite rays against two-sided triangle surfaces. Construct a `Facet` per triangle and call `index` with as many leaves, nodes and temporary IDs as there are facets. Keep the same facet order after indexing. Supply a unit direction and an open interval in the coordinates of the input faces. A nearest hit has an index and weights 1−u−v, u and v in vertex order. Set `first` for binary occlusion. Treat an invalid result or overflow as a failed measurement. This is a floating-point visibility test. It cannot certify material thickness or a clearance.

## Screen separation

Import [separation.omg](separation.omg). Supply the finished header, vertices, halfedges and triangle metadata to one of the following queries. Every query takes the same final four arguments.

| Function | Selection arguments after the mesh | Pairs |
| --- | --- | --- |
| `nonneighbors` | None | All unordered pairs without a common vertex index. Tags are ignored. |
| `between_solids` | The second header, vertices, halfedges and metadata | Every face of the first solid against every face of the second, including equal local indices. |
| `between` | `first_id, second_id` | All faces of two distinct feature IDs 1–2047. Shared edges and corners count. |
| `against_base` | `first_id, required, forbidden` | One feature against faces with no feature metadata. Required and forbidden masks refer to the low 16 tag bits. |
| `against_flags` | `first_id, required, forbidden` | One feature against all faces matching the low-word flags, including stamped faces. At least one required bit must be set. |
| `between_base` | `first_required, first_forbidden, second_required, second_forbidden` | Two groups of faces with no feature metadata. Each group uses independent low 16 tag masks. |

Both masks apply to every selected face. All required bits must be set and all forbidden bits clear. The two groups in `between_base` must be nonempty and cannot share a triangle. Contact at a shared vertex or edge still counts. For example, select `TAG_OUTER` and `TAG_CAVITY` as required bits to measure the two sides of an unstamped shell. If a parting face deliberately closes the gap, use `TAG_PARTING` as a forbidden bit on each side and check the joint separately. Measure stamped features separately with `between` and `against_base`.

| `between_seated` | The same meshes plus an array of `Seat` bearing disks | Allow local face contact at an explicit mating plane. |

For each seat, supply a center in millimetres, a unit normal toward the first part, and a positive radius. A candidate pair is counted in `seat_pairs` only when all six vertices project inside the same disk and both triangles lie in their assigned half-spaces to within 0.0000001 mm. This removes the positive gap requirement for those pairs. A face that crosses the plane or extends outside the seat remains in the clearance search. An empty array uses the full surface test. Verify actual engagement separately. The pair count includes nearby faces and cannot establish physical contact.

For `between_solids`, supply two paired meshes in the same assembly frame. Size the work buffers for the second mesh only. This query traverses the first mesh directly and builds one tree on the second. A positive surface gap can also occur when one solid is completely inside material, so establish the initial pose independently. The measurement covers the supplied pose only.

Use a positive `search_mm` up to 1,000,000. The bound is capped at this distance. Allocate one [BvhLeaf](../core/collider.omg), one BvhNode and one u32 per mesh triangle. Use one set of work buffers serially. For example, a headless caller can reuse the Boolean leaves and nodes after the last operation and the integer export buffer before export.

```omega
let gap: |separation|::Result = |separation|::between(
    @part.hdr, @part.v[..], @part.he[..], @part.t[..], exterior_id, interior_id,
    2.5, @mutable work.la[..], @mutable work.na[..], @mutable export_work.li[..]
);
```

- Require `valid` first. An invalid mesh, missing feature, empty pair set, exhausted storage or incomplete tree invalidates the query. The tree must contain each primitive once. The inspector checks child references, enclosing boxes and an unpruned traversal before relying on the collider's fixed stack. A full output buffer is safe because its length covers every leaf.
- `eligible` counts selected pairs. `tested` counts those requiring a triangle comparison after box pruning. Each such comparison uses face normals, edge cross products, in-plane edge normals and vertex-to-segment directions. Every proposed axis is evaluated against both complete triangles. The strongest projected gap contributes a lower bound. Arithmetic uses f64 in a ±1,000,000 mm workspace with a 0.0000001 mm numerical allowance.
- A positive `lower_mm` bounds the minimum separation of the selected triangular surfaces within the search cap. A bound below the requested clearance leaves the clearance unresolved. `unresolved` counts pairs without a positive separating bound. A zero can indicate contact, intersection or a gap within numerical uncertainty. When `witness` is true, `first_face` and `second_face` identify a limiting pair, and `point` is the centroid of the first face for navigation.
- A non-neighbor screen deliberately skips all pairs sharing an index, including possible folds through that vertex. Coincident positions with different indices stay in scope. The screen cannot establish absence of all self-intersections, minimum material thickness through a continuous wall or whether one solid surrounds another.

Run the [separation tests](../../tests/solid_kernel/separation_test.omg) from the repository root.

```sh
omega build --offline --compare-tests --group SeparationTests::run --psi-work-budget 150000000 source/geometry/build.omg
```

## Check rigid assembly travel

[travel.screen](travel.omg) evaluates `straight` and `arc` paths between two paired solids in their common frame. Supply one spare point per moving vertex, plus the three scratch arrays used by `between_solids`. Establish the initial fit independently. A fully enclosed solid can have positive surface clearance.

- For a translation, specify two offsets from the supplied geometry in millimetres.
- For a hinge, specify a point on the axis in millimetres, a nonzero direction and start and end angles in radians within ±2π. The right hand rule applies. A decreasing angle reverses travel. The query uses the specified angular interval, including any zero crossing.
- Each step advances at most 85% of the current separation lower bound above the requested minimum. For a hinge, the largest vertex radius times angular travel bounds the displacement of every point in each triangular face. Every pose uses the original vertices and fresh spatial bounds.

Require `passed`. The constructors set `max_poses` to 128. Choose 1–4096 poses for a different work budget. If a safe next step exists but needs another pose beyond the budget, `exhausted` is true and the path fails. Increase the budget and replay the original path. A failed path with `exhausted` false can indicate invalid data, insufficient scratch, an increment below the separation guard or actual interference. Inspect the last bound and witnesses before drawing conclusions. The fixed face centroid identifies a triangle and can be far from the closest point.

`at_mm` records linear travel or maximum arc travel, `at_rad` the current hinge angle and `separation` the last checked pose. On success, `swept_mm` bounds clearance from below over the **entire** stroke. Each interval contributes its starting lower bound minus the displacement budget used, including any shortened final step. Also include the endpoint bound. A failed path reports zero for the stroke, even on budget exhaustion with a clear last pose.

When the design has curved stock and the solver has chords, reserve the combined maximum surface departures of both models in the requested minimum. Subtract the same reserve from the successful stroke bound to recover a conservative clearance for those design surfaces. Establish the error bound for every affected surface and verify the initial fit and topology first. Include any assembly tolerances separately.

`SeparationTests` includes two clear end intervals that cross an obstruction when joined. Both motion directions and short scratch storage are exercised.

## Reach a moving edge

Supply a window whose minimum and maximum agree along the station axis, then choose another axis and an outward sign. For a wing at a fixed Z, measure toward positive or negative X. The outermost projected X comes from all triangles intersecting that Z plane, including any widening of the unmarked base. The remaining Y bounds constrain the path endpoint. They do not limit the silhouette search.

Require `valid` and pass `region` to `between`. It excludes positions farther inboard than the supplied allowance in millimetres. The original window still constrains the endpoint, and a support outside its outward interval fails. Inspect `face` and `support` separately from the path witnesses. For a part with several unrelated bodies on the same plane, supply only the relevant paired body. Use independent surveyed sections to catch a wrongly positioned edge. A connected patch can follow a distorted contour.

Use `sight.survey` to look for oblique paths through a known opening. Supply surface samples, points spanning the aperture, a small positive allowance for self hits and the length to continue beyond the opening. Use the same units throughout. A blocker on either side of the aperture counts. The survey tests every pair, reporting the first open pair by index. Require `valid`, the full sample count and zero exposures when screening a concealed region. Empty input, coincident points, a source too close to the opening and invalid casts fail the measurement. Sample both sides of a seam and repeat on the exported assembly. Clear samples alone give no bound on unsampled paths.

Use `sight.fan` to find the first visible part through a narrow clearance. Give each triangle an owner in the original facet order. Sample points on the limiting rim and step vectors pointing inwards. Each cast begins at `point − outside × step` and ends at `point + inside × step`. For an inclined ray, choose the step to cross one unit of axial depth. Put the start beyond every exterior face and the end beyond the protected stock. Distance to the first exposed target is measured from the start in the same units as the mesh.

Check the full point count times the step count. Report misses separately from blocked rays. An uncovered target, a nearer blocker and a path missing all stock have distinct outcomes. Repeat on moving assemblies after transforming the facets and rebuilding the index. [SeparationTests](../../tests/solid_kernel/separation_test.omg) exercises all three paths and malformed input.

## Measure a point against a surface

Import [proximity.omg](proximity.omg). Pass the active counts of the candidate mesh and a registered reference point in the same millimetre frame.

```omega
let d: |proximity|::Result = |proximity|::inspect(@part.v[..], @part.he[..], part.hdr.vcount, part.hdr.tcount, reference_point);
```

Check `valid` first. The query rejects empty or overrun inputs, invalid position indices, nonfinite coordinates and faces whose doubled area is at most 10⁻¹⁵ mm². For a valid surface, `distance_mm` is the Euclidean distance to `point`. Equal distances retain the first zero-based `triangle` and its geometric `normal`. At a shared corner or edge the normal can be nonunique. The scan visits every triangle once per point with constant storage. Use it for sparse diagnostics. The [STL comparison](../../reference/README.md) uses a grid and shares the `closest(p, a, b, c)` projection.

Only read `signed_mm` when `has_sign` is true. Positive means the candidate encloses the reference point. Negative means the point is outside the material. For a hollow part the enclosing cavity also counts as outside. This requires a complete nonintersecting boundary. Weld split shading vertices and build reciprocal halfedge pairs before requesting a sign. `paired` checks opposite directed edges, leaving unpaired or open geometry measurable unsigned. Check self-intersections and vertex fans separately.

Three forward rays test crossing parity, one along +Y and two oblique. A grazing or edge hit discards that direction. At least two unambiguous rays must agree and none may disagree. `votes` counts retained directions, `odd` counts those with odd crossing parity. Within 10⁻⁹ mm of contact, or with insufficient agreement, the sign is unknown. Treat those cases as unresolved where a sign is required.

Keep [fixed-station](../../reference/README.md) residuals alongside these distances. On a steep wall a vertical residual of 0.8 mm can coincide with a shortest distance below 0.08 mm. Conversely, the nearest triangle can land on the back of a thin wall or on a different feature. Inspect its coordinates and orientation before interpreting a discrepancy.
