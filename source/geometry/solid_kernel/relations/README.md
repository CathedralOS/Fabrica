# Surface relationships

[Kernel](../README.md) · [Geometry](../../README.md) · [Executable examples](../../tests/solid_kernel/relations_test.omg)

Check the **finished paired solid** after Boolean operations, welding and cleanup. The product supplies two disjoint, closed boxes in millimetres. Place them from independent datums. A box computed from the end of the candidate feature would follow that feature when it shrinks.

| Question | Entry |
| --- | --- |
| Does one connected surface reach both locations? | [reach.patch](reach.omg) follows triangles sharing a nonzero edge. |
| Do two surfaces share an uninterrupted boundary? | [reach.seam](reach.omg) follows paired edges through their vertices. |
| What counts as a hit? | [clip.omg](clip.omg) intersects triangles and segments with the anchor boxes and optional corridor. |
| Can two islands impersonate one surface? | [forest.omg](forest.omg) joins by rank and stores independent endpoint marks per component. |
| Can a duplicated shading normal hide a sharp edge? | [mesh.omg](mesh.omg) reconstructs geometric normals from the positions and checks reciprocal pairs. |

## Ask a question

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

## Interpret the result

- `valid` requires a well-formed request, sufficient scratch and a paired model with reciprocal halfedges and nondegenerate faces. A seam additionally requires one incident fan per referenced vertex. Check the source manifold before calling. This query does not detect self-intersections.
- `connected` requires one component reaching both boxes. When it is false, `from_hit` and `to_hit` can both be true for different islands. Each available witness has a point and a zero-based face number. Seam witnesses also carry the opposite face number. Absent face numbers use `INVALID_U32`.
- `components` counts all surviving components and `selected` counts their triangles or undirected seam edges. For seams, `length_mm` sums all retained segments and `connected_length_mm` sums the segments of one spanning component, including branches. These lengths are zero for a patch. A connected result alone neither guarantees a unique path nor constrains its width or step height. Pair it with dimensional requirements.
- Spatial clipping uses the supplied double-precision coordinates with no implicit gap tolerance. The result covers the input tessellation. Manufacturing variation and the accuracy of the original datums need separate checks.

Run `omega build --offline --compare-tests --group RelationsTests::run source/geometry/build.omg` from the repository root.
