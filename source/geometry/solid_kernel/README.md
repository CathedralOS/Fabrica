# Solid Modeling Kernel (`source/geometry/solid_kernel/`)

Entry facade [`kernel.omg`](kernel.omg) + 4 focused doors:

| Door | Purpose | Modules |
| --- | --- | --- |
| [`core/`](core/) | Half-edge `Solid` types, manifold topology ops, 2D sketches, face/edge selectors, BVH collider, transforms | `types.omg`, `solid_core.omg`, `sketch2d.omg`, `selectors.omg`, `collider.omg`, `solid_xform.omg` |
| [`boolean/`](boolean/) | Exact 2-manifold 3D CSG booleans & 2D triangulation | `boolean3.omg`, `boolean_edges.omg`, `boolean_geom.omg`, `boolean_kernels.omg`, `boolean_result.omg`, `exact_tri2d.omg` |
| [`ops/`](ops/) | Primitives, extrude/revolve/sweep, bevel/fillet, hollow shelling, 3D parting split, master solids, mechanical & CSG builders | `solid_prims.omg`, `solid_sweep.omg`, `solid_bevel.omg`, `solid_bevel_math.omg`, `solid_shell.omg`, `solid_parting.omg`, `solid_master.omg`, `solid_mech.omg`, `solid_csg_builder.omg` |
| [`export/`](export/) | Crease-aware rendering, binary STL and FCAD v2 triangle parity | [solid_export.omg](export/solid_export.omg), [packed_solid.omg](export/packed_solid.omg), [headless compiler guide](../../platform/headless/solid/README.md) |

## Preserve a feature through a Boolean

Use [features.identify](core/features.omg) on each unmarked cutter before batching. The high word holds the product's feature number (1–2047), manufacturing role and an opt-in crease. The low word retains the topology flags. Reuse the feature number across related operations, for example a boss, bore and counterbore, and distinguish them by role. The headless [slot helpers](../../platform/headless/solid/solid_arena.omg) propagate stamping failures.

Use [fsel_feature](core/selectors.omg) for descendants and `inspect` for their area and bounds. Absence fails coverage even on an otherwise valid solid. Coplanar splits can leave zero-area triangles before cleanup, so check `zero_area` on the finished part. Coverage alone says nothing about diameter or function. A crease prevents sharing a shading normal across that boundary. It does not change the shape.
